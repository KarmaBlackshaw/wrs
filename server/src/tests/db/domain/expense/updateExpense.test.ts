import { randomUUID } from "node:crypto";
import type { TExpenseUpdate } from "@wrs/contract/expense";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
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
  await insertExpense({ db, id: expenseId, categoryId, paidBy: cashierId, amount: 500, source: "drawer", drawerSessionId: sessionId, consumableId, qty: 2 });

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
