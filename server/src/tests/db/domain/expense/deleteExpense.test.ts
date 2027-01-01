import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { deleteExpense } from "../../../../domain/expense/deleteExpense.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let cookies: Record<string, string>;
let consumableId: string;
let sessionId: string;
let expenseId: string;
const categoryId = randomUUID();

const remove = () => postRpc({ app: seeded.app, cookies, fn: "delete_expense", payload: { id: expenseId } });

const insertStored = async (drawerSessionId: string) => {
  await insertExpense({
    db: seeded.db,
    id: expenseId,
    categoryId,
    paidBy: cashierId,
    amount: 500,
    source: "drawer",
    drawerSessionId,
    consumableId,
    qty: 2,
  });
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertExpenseCategory({ db, id: categoryId, name: "Deleting" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("expenses").execute();
  await db.updateTable("drawer_sessions").set({ closed_at: "2026-01-02T00:00:00Z" }).where("closed_at", "is", null).execute();
  consumableId = randomUUID();
  sessionId = randomUUID();
  expenseId = randomUUID();
  await insertConsumable({ db, id: consumableId, name: `Cap ${consumableId}` });
});

afterAll(async () => {
  await seeded.close();
});

test("two deletes write one reversal", async () => {
  const { db } = seeded;
  await insertDrawerSession({ db, id: sessionId, cashierId });
  await insertStored(sessionId);
  const held = await holdTransaction(db);
  await held.selectFrom("expenses").select("id").where("id", "=", expenseId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: remove, second: remove });

  const entries = await db.selectFrom("stock_entries").select(["kind", "qty", "ref_id"]).where("consumable_id", "=", consumableId).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 404]);
  expect(entries).toEqual([{ kind: "expense_reversal", qty: -2, ref_id: expenseId }]);
});

test("a closed drawer keeps its expected cash", async () => {
  const { db } = seeded;

  await insertDrawerSession({
    db,
    id: sessionId,
    cashierId,
    openingCash: 1000,
    closedAt: "2026-01-02T00:00:00Z",
    countedCash: 400,
    expectedCash: 500,
    variance: -100,
  });

  await insertStored(sessionId);

  const response = await remove();

  const session = await db.selectFrom("drawer_sessions").select(["expected_cash", "variance"]).where("id", "=", sessionId).executeTakeFirstOrThrow();
  expect(response.statusCode).toBe(200);
  expect(session).toEqual({ expected_cash: 500, variance: -100 });
});

test("records the caller and the time of the call", async () => {
  const { db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await insertDrawerSession({ db, id: sessionId, cashierId });
  await insertStored(sessionId);

  await runHandler({ db, actorId: ownerId, now: new Date("2026-06-30T17:00:00Z"), run: (ctx) => deleteExpense(ctx, { id: expenseId }) });

  const row = await db.selectFrom("expenses").select(["deleted_by", "deleted_at"]).where("id", "=", expenseId).executeTakeFirstOrThrow();
  expect(row).toEqual({ deleted_by: ownerId, deleted_at: new Date("2026-06-30T17:00:00Z") });
});

test("does not wait for a drawer session that another call holds", async () => {
  const { db } = seeded;
  await insertDrawerSession({ db, id: sessionId, cashierId });
  await insertStored(sessionId);
  const held = await holdTransaction(db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", sessionId).forUpdate().execute();

  const call = startTracked(remove);
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(false);
  expect(response.statusCode).toBe(200);
});
