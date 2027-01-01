import { randomUUID } from "node:crypto";
import type { TExpenseUpdate } from "@wrs/contract/expense";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { insertFile } from "../../support/insertFile.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let ownerCookies: Record<string, string>;
let cashierCookies: Record<string, string>;
let consumableId: string;
let sessionId: string;
let expenseId: string;
const categoryId = randomUUID();
const otherConsumableId = randomUUID();
const unknownId = randomUUID();

const update = (body: TExpenseUpdate) => postRpc({ app: seeded.app, cookies: ownerCookies, fn: "update_expense", payload: { id: expenseId, body } });

const closeDrawer = () =>
  seeded.app.inject({
    method: "POST",
    url: "/api/rpc/close_drawer",
    payload: { body: { countedCash: 500 } },
    cookies: cashierCookies,
    headers: { "x-workspace": "cashier" },
  });

const readExpense = () => seeded.db.selectFrom("expenses").select(["amount", "note", "updated_at"]).where("id", "=", expenseId).executeTakeFirstOrThrow();

const readEntries = () =>
  seeded.db
    .selectFrom("stock_entries")
    .select(["kind", "qty"])
    .where("consumable_id", "=", consumableId)
    .where("ref_id", "=", expenseId)
    .orderBy("qty")
    .execute();

const readOnHand = async () => {
  const { onHand } = await seeded.db
    .selectFrom("stock_entries")
    .select((eb) => eb.fn.sum<number>("qty").as("onHand"))
    .where("consumable_id", "=", consumableId)
    .executeTakeFirstOrThrow();

  return onHand;
};

const closeStored = async () => {
  await seeded.db
    .updateTable("drawer_sessions")
    .set({ closed_at: "2026-01-02T00:00:00Z", counted_cash: 500, expected_cash: 500, variance: 0 })
    .where("id", "=", sessionId)
    .execute();
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  ownerCookies = await logInCookies({ app, username: "owner" });
  cashierCookies = await logInCookies({ app, username: "cashier" });
  await insertExpenseCategory({ db, id: categoryId, name: "Updating" });
  await insertConsumable({ db, id: otherConsumableId, name: "Other cap" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("expenses").execute();
  await db.updateTable("drawer_sessions").set({ closed_at: "2026-01-02T00:00:00Z" }).where("closed_at", "is", null).execute();
  consumableId = randomUUID();
  sessionId = randomUUID();
  expenseId = randomUUID();
  await insertConsumable({ db, id: consumableId, name: `Cap ${consumableId}` });
  await insertDrawerSession({ db, id: sessionId, cashierId, openingCash: 1000 });

  await insertExpense({
    db,
    id: expenseId,
    categoryId,
    paidBy: cashierId,
    amount: 500,
    source: "drawer",
    drawerSessionId: sessionId,
    consumableId,
    qty: 2,
    note: "ice",
  });

  await db
    .insertInto("stock_entries")
    .values({ id: randomUUID(), consumable_id: consumableId, kind: "restock", qty: 2, created_by: cashierId, created_at: "2026-01-01T00:00:00Z" })
    .execute();
});

afterAll(async () => {
  await seeded.close();
});

test("a new amount behind a close answers 409 and changes nothing", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", sessionId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: closeDrawer, second: () => update({ amount: 900 }) });

  const expense = await readExpense();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "expense.session_closed" });
  expect(expense.amount).toBe(500);
});

test("two quantity updates leave the last quantity on hand", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("expenses").select("id").where("id", "=", expenseId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => update({ qty: 5 }), second: () => update({ qty: 7 }) });

  const onHand = await readOnHand();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(onHand).toBe(7);
});

test("a changed quantity takes the stored one off and puts the new one on", async () => {
  await update({ qty: 5 });

  const entries = await readEntries();

  expect(entries).toEqual([
    { kind: "expense_reversal", qty: -2 },
    { kind: "restock", qty: 5 },
  ]);
});

test("the stored consumable sent in capitals is no change, also for a closed drawer", async () => {
  await closeStored();

  const response = await update({ consumableId: consumableId.toUpperCase() });

  const entries = await readEntries();
  expect(response.statusCode).toBe(200);
  expect(entries).toEqual([]);
});

test("an empty body keeps updatedAt", async () => {
  const before = await readExpense();

  const response = await update({});

  const after = await readExpense();
  expect(response.statusCode).toBe(200);
  expect(after).toEqual(before);
});

test("a closed drawer accepts a note and refuses a new amount", async () => {
  await closeStored();

  const noted = await update({ note: "later" });
  const raised = await update({ amount: 900 });

  const expense = await readExpense();
  expect([noted.statusCode, raised.statusCode]).toEqual([200, 409]);
  expect(expense).toMatchObject({ amount: 500, note: "later" });
});

test("a quantity outside its column answers 500 and writes nothing", async () => {
  const response = await update({ qty: 10_000_000 });

  const entries = await readEntries();
  expect(response.statusCode).toBe(500);
  expect(entries).toEqual([]);
});

const NO_PAIR = { consumable_id: null, qty: null };
const SESSION_CLOSED = { code: "expense.session_closed" };
const REFERENCE = { code: "reference.not_found", message: "Referenced record not found." };
const NO_CONSUMABLE = { code: "reference.not_found", message: "Consumable not found.", details: { field: "consumableId" } };

const toHalfPair = (field: "consumableId" | "qty") => ({ code: "validation", message: "Consumable and qty go together.", details: { field } });

const readRow = () => seeded.db.selectFrom("expenses").selectAll().where("id", "=", expenseId).executeTakeFirstOrThrow();

const readWritten = () =>
  seeded.db.selectFrom("stock_entries").select(["consumable_id", "kind", "qty"]).where("ref_id", "=", expenseId).orderBy("qty").execute();

test.each([
  { name: "a closed drawer before half a pair", stored: NO_PAIR, isClosed: true, body: { qty: 2 }, status: 409, error: SESSION_CLOSED },
  { name: "a closed drawer before an unknown category", isClosed: true, body: { amount: 900, categoryId: unknownId }, status: 409, error: SESSION_CLOSED },
  { name: "a new quantity alone on a closed drawer", isClosed: true, body: { qty: 3 }, status: 409, error: SESSION_CLOSED },
  { name: "a new consumable alone on a closed drawer", isClosed: true, body: { consumableId: otherConsumableId }, status: 409, error: SESSION_CLOSED },
  { name: "a quantity that only rounds to the stored one on a closed drawer", isClosed: true, body: { qty: 2.0004 }, status: 409, error: SESSION_CLOSED },
  { name: "a new amount for a drawer expense with no session", stored: { drawer_session_id: null }, body: { amount: 900 }, status: 409, error: SESSION_CLOSED },
  {
    name: "a missing consumable before an unknown category",
    stored: NO_PAIR,
    body: { qty: 2, categoryId: unknownId },
    status: 422,
    error: toHalfPair("consumableId"),
  },
  { name: "a missing quantity", stored: NO_PAIR, body: { consumableId: otherConsumableId }, status: 422, error: toHalfPair("qty") },
  { name: "an unknown category", body: { categoryId: unknownId }, status: 422, error: { ...REFERENCE, details: { field: "categoryId" } } },
  { name: "an unknown file", body: { receiptFileId: unknownId }, status: 422, error: { ...REFERENCE, details: { field: "receiptFileId" } } },
  { name: "an unknown consumable", body: { consumableId: unknownId }, status: 422, error: NO_CONSUMABLE },
  {
    name: "an unknown category before an unknown file",
    body: { categoryId: unknownId, receiptFileId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "categoryId" } },
  },
  {
    name: "an unknown category before an unknown consumable",
    body: { categoryId: unknownId, consumableId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "categoryId" } },
  },
  {
    name: "an unknown file before an unknown consumable",
    body: { receiptFileId: unknownId, consumableId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "receiptFileId" } },
  },
])("refuses $name and changes nothing", async ({ stored, isClosed, body, status, error }) => {
  if (stored) {
    await seeded.db.updateTable("expenses").set(stored).where("id", "=", expenseId).execute();
  }

  if (isClosed) {
    await closeStored();
  }

  const before = await readRow();

  const response = await update(body);

  const after = await readRow();
  const written = await readWritten();
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject(error);
  expect(after).toEqual(before);
  expect(written).toEqual([]);
});

test("a changed consumable takes the stored quantity off the stored consumable", async () => {
  await update({ consumableId: otherConsumableId, qty: 5 });

  const written = await readWritten();

  expect(written).toEqual([
    { consumable_id: consumableId, kind: "expense_reversal", qty: -2 },
    { consumable_id: otherConsumableId, kind: "restock", qty: 5 },
  ]);
});

test("a null note and receipt clear the stored ones and the date stays", async () => {
  const receiptFileId = randomUUID();
  await insertFile({ db: seeded.db, id: receiptFileId, uploadedBy: cashierId });
  await seeded.db.updateTable("expenses").set({ receipt_file_id: receiptFileId }).where("id", "=", expenseId).execute();

  await update({ note: null, receiptFileId: null });

  const row = await readRow();
  expect(row).toMatchObject({ note: null, receipt_file_id: null, date: "2026-01-01" });
});

test("an owner expense takes a new amount without a drawer session", async () => {
  await seeded.db.updateTable("expenses").set({ source: "owner", drawer_session_id: null }).where("id", "=", expenseId).execute();

  const response = await update({ amount: 900 });

  const row = await readRow();
  expect(response.statusCode).toBe(200);
  expect(row.amount).toBe(900);
});
