import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { compareSides } from "../../../parity/compare/compareSides.ts";
import { compareAnswers } from "../../../parity/run/compareAnswers.ts";
import type { TJson, TObservation, TRowDiff } from "../../../parity/types.ts";

const KNOWN_FIRST = "00000000-0000-4000-8000-000000000001";
const KNOWN_SECOND = "00000000-0000-4000-8000-000000000002";
const NEW_FIRST = "11111111-1111-4111-8111-111111111111";
const NEW_SECOND = "22222222-2222-4222-8222-222222222222";
const TRANSACTION_TIME = "2026-12-30 10:00:00.123456+00";

const toObservation = (result: TJson, rows: TRowDiff[] = []): TObservation => ({
  outcome: { kind: "ok", result },
  rows,
  locks: [],
  strayRows: [],
  isAborted: false,
  transactionTime: TRANSACTION_TIME,
});

const toReceipt = (id: string, amount: string): TRowDiff => ({ table: "public.receipts", key: id, before: null, after: { id, amount } });

type TCompareWithOptions = { node: TObservation; answers: [TObservation, ...TObservation[]]; resultSchema?: z.ZodType; isDerivedCase?: boolean };

const compareWith = async ({ node, answers, resultSchema, isDerivedCase = true }: TCompareWithOptions) => {
  const [first, ...later] = answers;
  const last = answers.at(-1) ?? first;
  const replays = later.values();
  const observeAgain = vi.fn(async () => replays.next().value ?? last);

  const compared = await compareAnswers({
    first,
    observeAgain,
    compare: (oracle) =>
      compareSides({
        fn: "receive_purchase_order",
        oracle,
        node,
        args: {},
        knownIds: new Set([KNOWN_FIRST, KNOWN_SECOND]),
        times: { oracle: [[oracle.transactionTime]], node: [[node.transactionTime]] },
        isPasswordMatch: async () => false,
        resultSchema,
        isDerivedCase,
        isLockChecked: true,
      }),
  });

  return { ...compared, observeAgain };
};

const inOrder = toObservation({ receipts: [{ id: KNOWN_FIRST }, { id: KNOWN_SECOND }] });
const swapped = toObservation({ receipts: [{ id: KNOWN_SECOND }, { id: KNOWN_FIRST }] });

describe("compareAnswers", () => {
  test("passes without a rerun when the first answers are equal", async () => {
    const { differences, orderNotes, observeAgain } = await compareWith({ node: inOrder, answers: [inOrder] });

    expect(differences).toEqual([]);
    expect(orderNotes).toEqual([]);
    expect(observeAgain).not.toHaveBeenCalled();
  });

  test("passes with a note when the old SQL gives the same order on a rerun", async () => {
    const { differences, orderNotes, observeAgain } = await compareWith({ node: swapped, answers: [inOrder, inOrder, swapped] });

    expect(differences).toEqual([]);
    expect(orderNotes).toEqual(["the old SQL gives more than one order here (2 replays)"]);
    expect(observeAgain).toHaveBeenCalledTimes(2);
  });

  test("fails with the first differences when no rerun gives the order", async () => {
    const other = toObservation({ receipts: [{ id: KNOWN_FIRST }, { id: KNOWN_SECOND }], total: 5 });
    const { differences, orderNotes, observeAgain } = await compareWith({ node: swapped, answers: [inOrder, other] });

    expect(differences).toEqual([
      { path: "response.receipts.0 (list order)", oracle: expect.stringContaining(KNOWN_FIRST), node: expect.stringContaining(KNOWN_SECOND) },
    ]);

    expect(orderNotes).toEqual([]);
    expect(observeAgain).toHaveBeenCalledTimes(500);
  });

  describe("with a result schema that one receipt breaks", () => {
    const resultSchema = z.object({ receipts: z.array(z.object({ id: z.literal(KNOWN_FIRST) })) });

    test("passes with both notes when a rerun gives the same order", async () => {
      const { differences, notes, orderNotes } = await compareWith({ node: swapped, answers: [inOrder, swapped], resultSchema });

      expect(differences).toEqual([]);
      expect(notes).toEqual([expect.stringMatching(/^result schema: the old result does not fit either: receipts\.0\.id: /)]);
      expect(orderNotes).toEqual(["the old SQL gives more than one order here (1 replay)"]);
    });

    test("fails with the first differences when no rerun gives the order", async () => {
      const { differences, observeAgain } = await compareWith({ node: swapped, answers: [inOrder], resultSchema });

      expect(differences.map(({ path }) => path)).toEqual(["response.receipts.0 (list order)", "result schema"]);
      expect(observeAgain).toHaveBeenCalledTimes(500);
    });

    test("fails without a rerun when only the schema differs", async () => {
      const { differences, observeAgain } = await compareWith({ node: inOrder, answers: [inOrder], resultSchema, isDerivedCase: false });

      expect(differences.map(({ path }) => path)).toEqual(["result schema"]);
      expect(observeAgain).not.toHaveBeenCalled();
    });
  });

  test("fails when the new code swaps the ids of new rows in a list", async () => {
    const rows = [toReceipt(NEW_FIRST, "100.00"), toReceipt(NEW_SECOND, "250.00")];
    const old = toObservation({ receiptIds: [NEW_FIRST, NEW_SECOND] }, rows);
    const node = toObservation({ receiptIds: [NEW_SECOND, NEW_FIRST] }, rows);
    const { differences, orderNotes, observeAgain } = await compareWith({ node, answers: [old] });

    expect(differences.map(({ path }) => path)).toEqual(expect.arrayContaining(["response.receiptIds.0", "response.receiptIds.1"]));
    expect(orderNotes).toEqual([]);
    expect(observeAgain).not.toHaveBeenCalled();
  });

  test("fails without a rerun when a value differs too", async () => {
    const node = toObservation({ receipts: [{ id: KNOWN_SECOND }, { id: KNOWN_FIRST }], total: 5 });
    const old = toObservation({ receipts: [{ id: KNOWN_FIRST }, { id: KNOWN_SECOND }], total: 6 });
    const { differences, observeAgain } = await compareWith({ node, answers: [old, node] });

    expect(differences.map(({ path }) => path).sort()).toEqual(["response.receipts.0 (list order)", "response.total"]);
    expect(observeAgain).not.toHaveBeenCalled();
  });

  test("fails without a rerun when the list order is in a saved row", async () => {
    const toSaved = (tags: string) => toObservation(null, [{ table: "public.receipts", key: KNOWN_FIRST, before: null, after: { id: KNOWN_FIRST, tags } }]);
    const { differences, observeAgain } = await compareWith({ node: toSaved('["b", "a"]'), answers: [toSaved('["a", "b"]'), toSaved('["b", "a"]')] });

    expect(differences).toHaveLength(1);
    expect(observeAgain).not.toHaveBeenCalled();
  });
});
