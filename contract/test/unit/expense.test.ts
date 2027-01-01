import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { expenseRpc } from "../../src/rpc/expense.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const REQUIRED = { categoryId: ID, amount: 1 };
const EMOJI = "\u{1f600}";

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

describe("expense create body", () => {
  it.each([
    { name: "amount 0", extra: { amount: 0 }, fields: ["body.amount"] },
    { name: "a consumable without a quantity", extra: { consumableId: ID }, fields: ["body.qty"] },
    { name: "a quantity without a consumable", extra: { qty: 1 }, fields: ["body.qty"] },
    { name: "quantity 0", extra: { consumableId: ID, qty: 0 }, fields: ["body.qty"] },
    { name: "a null consumable and quantity", extra: { consumableId: null, qty: null }, fields: ["body.consumableId", "body.qty"] },
    { name: "a null note", extra: { note: null }, fields: ["body.note"] },
    { name: "an empty note", extra: { note: "" }, fields: ["body.note"] },
    { name: "a note of spaces", extra: { note: "   " }, fields: ["body.note"] },
    { name: "a note of 255 characters between spaces", extra: { note: ` ${"a".repeat(255)} ` }, fields: undefined },
    { name: "a note of 255 two-unit characters", extra: { note: EMOJI.repeat(255) }, fields: undefined },
    { name: "a note of 256 characters", extra: { note: "a".repeat(256) }, fields: ["body.note"] },
  ])("$name", ({ extra, fields }) => {
    expect(toFields(expenseRpc.create_expense.args, { body: { ...REQUIRED, ...extra } })).toEqual(fields);
  });

  it("trims the note", () => {
    const args = expenseRpc.create_expense.args.parse({ body: { ...REQUIRED, note: "\u00a0 rent \n" } });

    expect(args.body.note).toBe("rent");
  });

  it("names the wrong fields in the order of the old checks", () => {
    const body = { receiptFileId: "x", qty: 0, consumableId: "x", note: "", amount: 0, categoryId: "x" };

    expect(toFields(expenseRpc.create_expense.args, { body })).toEqual([
      "body.categoryId",
      "body.amount",
      "body.note",
      "body.consumableId",
      "body.qty",
      "body.receiptFileId",
    ]);
  });
});

describe("expense update and delete", () => {
  it.each([
    { name: "a null note", body: { note: null }, fields: undefined },
    { name: "a null consumable", body: { consumableId: null }, fields: ["body.consumableId"] },
    { name: "a null quantity", body: { qty: null }, fields: ["body.qty"] },
  ])("$name", ({ body, fields }) => {
    expect(toFields(expenseRpc.update_expense.args, { id: ID, body })).toEqual(fields);
  });

  it("keeps a null id, which the handler answers as an unknown expense", () => {
    const update = expenseRpc.update_expense.args.parse({ id: null, body: {} });
    const deletion = expenseRpc.delete_expense.args.parse({ id: null });

    expect([update.id, deletion.id]).toEqual([null, null]);
  });
});

describe("expense list", () => {
  it.each([
    { query: { month: "2026-12" }, fields: undefined },
    { query: { month: "2026-13" }, fields: ["query.month"] },
    { query: { categoryId: "x", month: "2026-13" }, fields: ["query.month", "query.categoryId"] },
  ])("reads $query", ({ query, fields }) => {
    expect(toFields(expenseRpc.list_expenses.args, { query })).toEqual(fields);
  });

  it("accepts a total amount above the integer limit", () => {
    const page = { items: [], total: 2, page: 1, pageSize: 20, totals: { amount: 4_000_000_000 } };

    expect(toFields(expenseRpc.list_expenses.result, page)).toBeUndefined();
  });
});
