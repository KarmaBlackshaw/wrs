import { describe, expect, test } from "vitest";
import { compareObservations } from "../../../parity/compare/compareObservations.ts";
import type { TCells, TJson, TRowDiff } from "../../../parity/types.ts";

const id = (index: number) => `00000000-0000-4000-9000-${String(index).padStart(12, "0")}`;
const insert = (table: string, cells: TCells): TRowDiff => ({ table: `public.${table}`, key: cells.id ?? "", before: null, after: cells });
const ring = (ids: number[]) => ids.map((value, index) => insert("nodes", { id: id(value), next: id(ids[(index + 1) % ids.length] ?? 0) }));

type TPlainSide = { response?: TJson; rows?: TRowDiff[] };

const compare = (oracle: TPlainSide, node: TPlainSide, knownIds: string[] = []) =>
  compareObservations({
    oracle: { kind: "ok", response: null, rows: [], ...oracle },
    node: { kind: "ok", response: null, rows: [], ...node },
    knownIds: new Set(knownIds),
  });

const compareResponse = (oracle: TJson, node: TJson) => compare({ response: oracle }, { response: node }).differences;

describe("responses", () => {
  test("ignores key order", () => {
    expect(compareResponse({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toStrictEqual([]);
  });

  test("finds one wrong value", () => {
    expect(compareResponse({ items: [{ amount: 125 }] }, { items: [{ amount: 124 }] })).toStrictEqual([
      { path: "response.items.0.amount", oracle: "125", node: "124" },
    ]);
  });

  test.each<[string, TJson, TJson]>([
    ["number and text", 5, "5"],
    ["null and zero", null, 0],
    ["null and empty text", null, ""],
    ["a fraction of a centavo", 0.3, 0.30000000000000004],
    ["empty list and empty object", [], {}],
    ["false and null", false, null],
  ])("keeps apart: %s", (_, oracle, node) => {
    expect(compareResponse({ value: oracle }, { value: node })).toHaveLength(1);
    expect(compareResponse({ value: node }, { value: oracle })).toHaveLength(1);
  });

  test("tells an absent key from null, both ways", () => {
    expect(compareResponse({ note: null }, {})).toStrictEqual([{ path: "response.note", oracle: "null", node: "<absent>" }]);
    expect(compareResponse({}, { note: null })).toStrictEqual([{ path: "response.note", oracle: "<absent>", node: "null" }]);
  });

  test("finds one wrong list order", () => {
    expect(compareResponse([{ n: 1 }, { n: 2 }, { n: 3 }], [{ n: 1 }, { n: 3 }, { n: 2 }])).toStrictEqual([
      { path: "response.1 (list order)", oracle: '{"n":2}', node: '{"n":3}' },
    ]);
  });

  test("finds a longer and a shorter list, repeated items included", () => {
    expect(compareResponse([1, 1], [1])).toStrictEqual([{ path: "response.1", oracle: "1", node: "<absent>" }]);
    expect(compareResponse([1], [1, 1])).toStrictEqual([{ path: "response.1", oracle: "<absent>", node: "1" }]);
  });
});

describe("rows", () => {
  const payment = { table: "public.payments", key: "p1", before: { amount: "100", note: null }, after: { amount: "125", note: null } };

  test("ignores row order", () => {
    const other = { ...payment, key: "p2" };

    expect(compare({ rows: [payment, other] }, { rows: [other, payment] }).differences).toStrictEqual([]);
  });

  test("finds a missing and an extra row", () => {
    const missing = compare({ rows: [payment] }, { rows: [] }).differences;
    const extra = compare({ rows: [] }, { rows: [payment] }).differences;

    expect(missing).toStrictEqual([{ path: "rows public.payments p1", oracle: 'updated to {"amount":"125","note":null}', node: "<missing>" }]);
    expect(extra).toStrictEqual([{ path: "rows public.payments p1", oracle: "<missing>", node: 'updated to {"amount":"125","note":null}' }]);
  });

  test("finds the same row in another table", () => {
    expect(compare({ rows: [payment] }, { rows: [{ ...payment, table: "public.refunds" }] }).differences).toHaveLength(2);
  });

  test.each<[string, TRowDiff, string]>([
    ["after", { ...payment, after: { amount: "125.0", note: null } }, "rows public.payments p1 amount"],
    ["before", { ...payment, before: { amount: "99", note: null } }, "rows public.payments p1 amount (before)"],
    ["null and text null", { ...payment, after: { amount: "125", note: "null" } }, "rows public.payments p1 note"],
    ["absent column", { ...payment, after: { amount: "125" } }, "rows public.payments p1 note"],
    ["deleted, not updated", { ...payment, after: null }, "rows public.payments p1"],
    ["inserted, not updated", { ...payment, before: null }, "rows public.payments p1"],
  ])("compares cells as text: %s", (_, row, path) => {
    expect(compare({ rows: [payment] }, { rows: [row] }).differences.map((difference) => difference.path)).toStrictEqual([path]);
  });
});

describe("new ids", () => {
  const sales = (first: number, second: number) => [insert("sales", { id: id(first), total: "5" }), insert("sales", { id: id(second), total: "5" })];
  const line = (own: number, sale: number) => insert("lines", { id: id(own), sale: id(sale) });

  test("two equal sales with one equal line each are equal", () => {
    const { differences } = compare({ rows: [...sales(1, 2), line(3, 1), line(4, 2)] }, { rows: [line(5, 8), line(6, 7), ...sales(8, 7)] });

    expect(differences).toStrictEqual([]);
  });

  test("both lines on the same sale are not", () => {
    const { differences } = compare({ rows: [...sales(1, 2), line(3, 1), line(4, 2)] }, { rows: [...sales(8, 7), line(5, 8), line(6, 8)] });

    expect(differences.map(({ path }) => path)).toContainEqual(expect.stringMatching(/^rows public\.lines <new [0-9a-f]{16}> sale$/));
  });

  test("a response that names the other row is not equal", () => {
    const rows = (five: number, seven: number) => [insert("sales", { id: id(five), total: "5" }), insert("sales", { id: id(seven), total: "7" })];
    const { differences } = compare({ response: { id: id(1) }, rows: rows(1, 2) }, { response: { id: id(8) }, rows: rows(9, 8) });

    expect(differences[0]?.path).toBe("response.id");
  });

  test("rings of 3 and 3 are not one ring of 6", () => {
    const { differences } = compare({ rows: [...ring([1, 2, 3]), ...ring([4, 5, 6])] }, { rows: ring([1, 2, 3, 4, 5, 6]) });

    expect(differences.length).toBeGreaterThan(0);
    expect(differences.map(({ path }) => path)).not.toContain("new ids");
  });

  test("rings of 3, 3 and 6 fail as ambiguous even against the same data", () => {
    const { differences } = compare(
      { rows: [...ring([1, 2, 3]), ...ring([4, 5, 6]), ...ring([7, 8, 9, 10, 11, 12])] },
      { rows: [...ring([11, 12, 13, 14, 15, 16]), ...ring([21, 22, 23]), ...ring([31, 32, 33])] }
    );

    expect(differences).toStrictEqual([{ path: "new ids", oracle: expect.stringContaining("ambiguous"), node: "not compared" }]);
  });

  test("one id used for two rows is not equal to two ids", () => {
    const oracle = { response: [id(1), id(1)], rows: [] };

    expect(compare(oracle, { response: [id(8), id(8)] }).differences).toStrictEqual([]);
    expect(compare(oracle, { response: [id(8), id(9)] }).differences).not.toStrictEqual([]);
    expect(compare({ response: [id(8), id(9)] }, oracle).differences).not.toStrictEqual([]);
  });

  test("a response id that belongs to no row is not equal to the row's id", () => {
    const rows = (own: number) => [insert("sales", { id: id(own), total: "5" })];

    expect(compare({ response: id(1), rows: rows(1) }, { response: id(9), rows: rows(8) }).differences).not.toStrictEqual([]);
  });

  test("a known id must be the same id, and is never equal to a new one", () => {
    const known = [id(1), id(2)];

    expect(compare({ response: id(1) }, { response: id(2) }, known).differences).toStrictEqual([
      { path: "response", oracle: `"${id(1)}"`, node: `"${id(2)}"` },
    ]);

    expect(compare({ response: id(1) }, { response: id(9) }, known).differences).toHaveLength(1);
  });

  test("labels an id inside a composite key, a longer text and an object key", () => {
    const side = (first: number, second: number) => ({
      response: { [id(first)]: 5, [id(second)]: 7, text: `sale ${id(first)}!` },
      rows: [{ table: "public.links", key: `${id(first)},${id(second)}`, before: null, after: { a: id(first), b: id(second) } }],
    });

    expect(compare(side(1, 2), side(9, 8)).differences).toStrictEqual([]);
    expect(compare(side(1, 2), { ...side(9, 8), response: side(8, 9).response }).differences).not.toStrictEqual([]);
  });

  test("a swapped list of new rows is one difference", () => {
    const rows = (five: number, seven: number) => [insert("sales", { id: id(five), total: "5" }), insert("sales", { id: id(seven), total: "7" })];

    const { differences } = compare(
      {
        response: [
          { id: id(1), total: 5 },
          { id: id(2), total: 7 },
        ],
        rows: rows(1, 2),
      },
      {
        response: [
          { id: id(8), total: 7 },
          { id: id(9), total: 5 },
        ],
        rows: rows(9, 8),
      }
    );

    expect(differences.map(({ path }) => path)).toStrictEqual(["response.0 (list order)"]);
  });

  test("names the wrong cell of a new row, and counts the ids it upset", () => {
    const { differences, notes } = compare(
      { response: { id: id(1) }, rows: [insert("payments", { id: id(1), amount: "125" })] },
      { response: { id: id(8) }, rows: [insert("payments", { id: id(8), amount: "124" })] }
    );

    expect(differences).toStrictEqual([{ path: expect.stringMatching(/^rows public\.payments <new [0-9a-f]{16}> amount$/), oracle: "125", node: "124" }]);

    expect(notes).toStrictEqual(["new ids: 3 places also differ, check them once the values are equal"]);
  });

  test("a row whose cells do not repeat its new key still differs by key", () => {
    const row = (own: number): TRowDiff => ({ table: "public.sales", key: id(own), before: null, after: { total: "5" } });

    expect(compare({ response: id(1), rows: [row(1)] }, { response: id(9), rows: [row(8)] }).differences).toHaveLength(2);
  });
});
