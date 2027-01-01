import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCurrentDrawer } from "../../../../domain/drawer/getCurrentDrawer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const CLOSED_AT = "2026-01-02T00:00:00Z";
const NEWEST_ID = "00000000-0000-4000-b500-000000000001";
const LOW_ID = "00000000-0000-4000-b500-000000000002";
const HIGH_ID = "00000000-0000-4000-b500-000000000003";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let cashierId: string;
let otherCashierId: string;
const categoryId = randomUUID();

const readCurrent = () => runHandler({ db: seeded.db, actorId: cashierId, workspace: "cashier", run: getCurrentDrawer });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  otherCashierId = await readEmployeeId({ db, username: "washer" });
  await insertExpenseCategory({ db, id: categoryId, name: "Current drawer category" });
});

beforeEach(async () => {
  await seeded.db.updateTable("drawer_sessions").set({ closed_at: CLOSED_AT }).where("closed_at", "is", null).execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the expenses are the live drawer rows of the open session, newest first and then by id", async () => {
  const { db } = seeded;
  const sessionId = randomUUID();
  const otherSessionId = randomUUID();
  await insertDrawerSession({ db, id: sessionId, cashierId });
  await insertDrawerSession({ db, id: otherSessionId, cashierId, closedAt: CLOSED_AT });
  type TRow = Pick<Parameters<typeof insertExpense>[0], "id" | "createdAt" | "date" | "source" | "deletedAt" | "drawerSessionId">;
  const addExpense = (row: TRow) => insertExpense({ db, categoryId, paidBy: cashierId, amount: 100, source: "drawer", drawerSessionId: sessionId, ...row });
  await addExpense({ id: LOW_ID, createdAt: "2026-01-02T00:00:00Z", date: "2026-01-05" });
  await addExpense({ id: HIGH_ID, createdAt: "2026-01-02T00:00:00Z" });
  await addExpense({ id: NEWEST_ID, createdAt: "2026-01-03T00:00:00Z" });
  await addExpense({ id: randomUUID(), createdAt: "2026-01-04T00:00:00Z", source: "owner" });
  await addExpense({ id: randomUUID(), createdAt: "2026-01-04T00:00:00Z", deletedAt: CLOSED_AT });
  await addExpense({ id: randomUUID(), createdAt: "2026-01-04T00:00:00Z", drawerSessionId: otherSessionId });

  const current = await readCurrent();

  expect(current?.session.id).toBe(sessionId);
  expect(current?.expenses.map(({ id }) => id)).toEqual([NEWEST_ID, HIGH_ID, LOW_ID]);
});

test("a closed drawer of the caller and an open drawer of another cashier answer null", async () => {
  const { db } = seeded;
  await insertDrawerSession({ db, id: randomUUID(), cashierId, closedAt: CLOSED_AT });
  await insertDrawerSession({ db, id: randomUUID(), cashierId: otherCashierId });

  const current = await readCurrent();

  expect(current).toBeNull();
});
