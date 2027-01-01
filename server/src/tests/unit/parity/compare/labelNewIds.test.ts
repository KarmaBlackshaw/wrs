import { describe, expect, test } from "vitest";
import { compareObservations } from "../../../parity/compare/compareObservations.ts";
import { findTie } from "../../../parity/compare/findTie.ts";
import { isIndependentTie } from "../../../parity/compare/isIndependentTie.ts";
import { refineLabels } from "../../../parity/compare/refineLabels.ts";
import { splitTie } from "../../../parity/compare/splitTie.ts";
import { toIdDocuments } from "../../../parity/compare/toIdDocuments.ts";
import type { TCells, TJson, TRowDiff } from "../../../parity/types.ts";

const id = (index: number) => `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
const insert = (table: string, cells: TCells): TRowDiff => ({ table: `public.${table}`, key: cells.id ?? "", before: null, after: cells });

const RIDER_ID = id(900_001);
const OTHER_RIDER_ID = id(900_002);
const KNOWN_IDS = new Set([RIDER_ID, OTHER_RIDER_ID]);
const ROW_COUNT = 1001;
const LARGE_TIE_TIMEOUT = 30_000;

const toOwnerships = (first: number, count: number) =>
  Array.from({ length: count }, (_, index) => insert("customer_ownerships", { id: id(first + index), rider_id: RIDER_ID }));

const compareRowSets = (oracle: TRowDiff[], node: TRowDiff[]) =>
  compareObservations({
    oracle: { kind: "ok", response: null, rows: oracle },
    node: { kind: "ok", response: null, rows: node },
    knownIds: KNOWN_IDS,
  }).differences;

const isTieIndependent = (response: TJson, rows: TRowDiff[]) => {
  const side = refineLabels(toIdDocuments({ kind: "ok", response, rows }, KNOWN_IDS));

  return isIndependentTie(side, findTie(side.labels)?.label ?? "");
};

describe("a large tie of independent ids", () => {
  test(
    "1001 identical rows on both sides are equal",
    () => {
      expect(compareRowSets(toOwnerships(1, ROW_COUNT), toOwnerships(5001, ROW_COUNT))).toStrictEqual([]);
    },
    LARGE_TIE_TIMEOUT
  );

  test(
    "finds the one row that one side does not have",
    () => {
      const row = expect.stringContaining(RIDER_ID);
      const path = expect.stringContaining("rows public.customer_ownerships");

      expect(compareRowSets(toOwnerships(1, ROW_COUNT), toOwnerships(5001, ROW_COUNT - 1))).toStrictEqual([{ path, oracle: row, node: "<missing>" }]);
      expect(compareRowSets(toOwnerships(1, ROW_COUNT - 1), toOwnerships(5001, ROW_COUNT))).toStrictEqual([{ path, oracle: "<missing>", node: row }]);
    },
    LARGE_TIE_TIMEOUT
  );

  test(
    "finds the one row with another rider",
    () => {
      const node = [...toOwnerships(5001, ROW_COUNT - 1), insert("customer_ownerships", { id: id(9001), rider_id: OTHER_RIDER_ID })];

      expect(compareRowSets(toOwnerships(1, ROW_COUNT), node)).toStrictEqual([
        { path: expect.stringMatching(/ rider_id$/), oracle: RIDER_ID, node: OTHER_RIDER_ID },
      ]);
    },
    LARGE_TIE_TIMEOUT
  );
});

describe("which ties are independent", () => {
  const sale = (own: number) => insert("sales", { id: id(own), total: "5" });
  const line = (own: number, saleId: number) => insert("lines", { id: id(own), sale: id(saleId) });

  test("rows that share only an id no other row looks like", () => {
    expect(isTieIndependent(null, [sale(1), line(2, 1), line(3, 1)])).toBe(true);
  });

  test.each<[string, TJson, TRowDiff[]]>([
    ["rows that refer to each other", null, [insert("nodes", { id: id(1), next: id(2) }), insert("nodes", { id: id(2), next: id(1) })]],
    ["ids in one response", { [id(1)]: 1, [id(2)]: 1 }, [sale(1), sale(2)]],
    ["rows that refer to other tied rows", null, [sale(1), sale(2), line(3, 1), line(4, 2)]],
  ])("not %s", (_, response, rows) => {
    expect(isTieIndependent(response, rows)).toBe(false);
  });

  test("a split tie gives each tied id its own label", () => {
    const side = refineLabels(toIdDocuments({ kind: "ok", response: null, rows: toOwnerships(1, 3) }, KNOWN_IDS));

    const { labels } = splitTie(side, findTie(side.labels)?.label ?? "");

    expect(new Set(labels.values()).size).toBe(3);
  });

  test("linked tied rows are equal in any order", () => {
    const differences = compareRowSets([sale(1), sale(2), line(3, 1), line(4, 2)], [sale(8), sale(7), line(5, 7), line(6, 8)]);

    expect(differences).toStrictEqual([]);
  });
});
