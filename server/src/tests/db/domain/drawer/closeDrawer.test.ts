import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { closeDrawer } from "../../../../domain/drawer/closeDrawer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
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
let ownerId: string;
let cookies: Record<string, string>;
let sessionId: string;
const categoryId = randomUUID();

const close = (countedCash: number) => postRpc({ app: seeded.app, cookies, fn: "close_drawer", payload: { body: { countedCash } } });

const readSession = () =>
  seeded.db
    .selectFrom("drawer_sessions")
    .select(["closed_at", "counted_cash", "expected_cash", "variance"])
    .where("id", "=", sessionId)
    .executeTakeFirstOrThrow();

const readShortages = () => seeded.db.selectFrom("shortages").select(["employee_id", "source", "cash", "containers"]).where("ref_id", "=", sessionId).execute();

const addShortageInsertFailure = async () => {
  const { db } = seeded;

  await sql
    .raw("create function public.c_shortage_failure() returns trigger language plpgsql as $$ begin raise exception 'planted shortage failure'; end $$")
    .execute(db);

  await sql.raw("create trigger c_shortage_failure before insert on public.shortages for each row execute function public.c_shortage_failure()").execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists c_shortage_failure on public.shortages").execute(db);
    await sql.raw("drop function if exists public.c_shortage_failure()").execute(db);
  });
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertExpenseCategory({ db, id: categoryId, name: "Close category" });
});

beforeEach(async () => {
  const { db } = seeded;

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  sessionId = randomUUID();
  await insertDrawerSession({ db, id: sessionId, cashierId: ownerId, openingCash: 1000 });
});

afterAll(async () => {
  await seeded.close();
});

test.each([
  { name: "one centavo short", counted: 999, variance: -1, shortages: [1] },
  { name: "exact", counted: 1000, variance: 0, shortages: [] },
  { name: "one centavo over", counted: 1001, variance: 1, shortages: [] },
])("a close $name stores the sums and its shortage", async ({ counted, variance, shortages }) => {
  const response = await close(counted);

  const session = await readSession();
  const rows = await readShortages();
  expect(response.json()).toMatchObject({ expectedCash: 1000, countedCash: counted, variance });
  expect(session).toMatchObject({ counted_cash: counted, expected_cash: 1000, variance });
  expect(session.closed_at).not.toBeNull();
  expect(rows).toEqual(shortages.map((cash) => ({ employee_id: ownerId, source: "drawer", cash, containers: 0 })));
});

test("a close and its shortage take the call time", async () => {
  const { db } = seeded;
  const now = new Date("2026-06-30T17:00:00Z");

  await runHandler({ db, actorId: ownerId, now, run: (ctx) => closeDrawer(ctx, { body: { countedCash: 900 } }) });

  const session = await readSession();
  const shortage = await db.selectFrom("shortages").select("created_at").where("ref_id", "=", sessionId).executeTakeFirstOrThrow();
  expect(session.closed_at).toEqual(now);
  expect(shortage.created_at).toEqual(now);
});

test("a delete_expense does not wait behind a close of its drawer", async () => {
  const { app, db } = seeded;
  const expenseId = randomUUID();
  await insertExpense({ db, id: expenseId, categoryId, paidBy: ownerId, amount: 100, source: "drawer", drawerSessionId: sessionId });
  const held = await holdTransaction(db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", sessionId).forUpdate().execute();

  const deletion = startTracked(() => postRpc({ app, cookies, fn: "delete_expense", payload: { id: expenseId } }));
  const isWaiting = await waitForLockWait({ db, isSettled: deletion.isSettled });
  await held.commit().execute();
  const response = await deletion.result;

  expect(isWaiting).toBe(false);
  expect(response.statusCode).toBe(200);
});

test("two closes of one drawer write one shortage", async () => {
  const { db } = seeded;
  const held = await holdTransaction(db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", sessionId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => close(900), second: () => close(800) });

  const rows = await readShortages();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "drawer.not_open" });
  expect(rows.map(({ cash }) => cash)).toEqual([100]);
});

test("a close whose shortage insert fails leaves the drawer open", async () => {
  await addShortageInsertFailure();

  const response = await close(900);

  const session = await readSession();
  expect(response.statusCode).toBe(500);
  expect(session).toEqual({ closed_at: null, counted_cash: null, expected_cash: null, variance: null });
});

test.each([
  { name: "an expected cash above the integer limit", sale: 2_147_483_647, expense: 0, counted: 2_147_483_647 },
  { name: "a variance above the integer limit", sale: 0, expense: 1300, counted: 2_147_483_647 },
])("a close with $name fails and changes nothing", async ({ sale, expense, counted }) => {
  const { db } = seeded;

  if (sale > 0) {
    await db
      .insertInto("walk_in_sales")
      .values({ id: randomUUID(), drawer_session_id: sessionId, amount: sale, payment_type: "cash", created_at: "2026-01-01T00:00:00Z" })
      .execute();
  }

  if (expense > 0) {
    await insertExpense({ db, id: randomUUID(), categoryId, paidBy: ownerId, amount: expense, source: "drawer", drawerSessionId: sessionId });
  }

  const response = await close(counted);

  const session = await readSession();
  const rows = await readShortages();
  expect(response.statusCode).toBe(500);
  expect(session).toEqual({ closed_at: null, counted_cash: null, expected_cash: null, variance: null });
  expect(rows).toEqual([]);
});
