import { randomUUID } from "node:crypto";
import type { TPermission } from "@wrs/contract/permission";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { createExpense } from "../../../../domain/expense/createExpense.ts";
import { toBodyReader } from "../../../../lib/validation/toBodyReader.ts";
import { rpcRegistry } from "../../../../rpc/index.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { insertFile } from "../../support/insertFile.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let washerId: string;
let cashierCookies: Record<string, string>;
let consumableId: string;
let sessionId: string;
const categoryId = randomUUID();
const unknownId = randomUUID();

const postAsCashier = (fn: "create_expense" | "close_drawer", body: object) =>
  seeded.app.inject({
    method: "POST",
    url: `/api/rpc/${fn}`,
    payload: { body },
    cookies: cashierCookies,
    headers: { "x-workspace": "cashier" },
  });

const createWithRestock = () => postAsCashier("create_expense", { categoryId, amount: 300, consumableId, qty: 2 });

const closeDrawer = () => postAsCashier("close_drawer", { countedCash: 1000 });

const readStored = async () => {
  const expenses = await seeded.db.selectFrom("expenses").select(["amount", "source", "drawer_session_id"]).execute();
  const entries = await seeded.db.selectFrom("stock_entries").select(["kind", "qty"]).where("consumable_id", "=", consumableId).execute();

  return { expenses, entries };
};

const holdSession = async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", sessionId).forUpdate().execute();

  return held;
};

const createAsWasher = async ({ workspace, codes, body }: { workspace: string; codes: readonly TPermission[]; body: object }) => {
  const workspaceCode: TPermission = workspace === "cashier" ? "sales.counter" : "inventory.view";

  await seeded.db
    .insertInto("employee_permission_overrides")
    .values([...codes, workspaceCode].map((permission) => ({ employee_id: washerId, permission, effect: "grant" })))
    .execute();

  return seeded.db
    .transaction()
    .setIsolationLevel("read committed")
    .execute((trx) => rpcRegistry.create_expense.run({ trx, rawArgs: { body }, actorId: washerId, workspace }));
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  washerId = await readEmployeeId({ db, username: "washer" });
  cashierCookies = await logInCookies({ app, username: "cashier" });
  await insertExpenseCategory({ db, id: categoryId, name: "Creating" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("expenses").execute();
  await db.updateTable("drawer_sessions").set({ closed_at: "2026-01-02T00:00:00Z" }).where("closed_at", "is", null).execute();
  await db.deleteFrom("employee_permission_overrides").where("employee_id", "=", washerId).execute();
  consumableId = randomUUID();
  sessionId = randomUUID();
  await insertConsumable({ db, id: consumableId, name: `Cap ${consumableId}` });
  await insertDrawerSession({ db, id: sessionId, cashierId, openingCash: 1000 });
});

afterAll(async () => {
  await seeded.close();
});

describe("the workspace and the permissions", () => {
  test.each([
    { workspace: "cashier", codes: ["expenses.record"], source: "drawer" },
    { workspace: "cashier", codes: ["expenses.manage"], source: "drawer" },
    { workspace: "cashier", codes: ["expenses.record", "expenses.manage"], source: "drawer" },
    { workspace: "owner", codes: ["expenses.manage"], source: "owner" },
    { workspace: "owner", codes: ["expenses.record", "expenses.manage"], source: "owner" },
  ] as const)("$workspace with $codes writes a $source expense", async ({ workspace, codes, source }) => {
    const washerSessionId = randomUUID();
    await insertDrawerSession({ db: seeded.db, id: washerSessionId, cashierId: washerId });

    await createAsWasher({ workspace, codes, body: { categoryId, amount: 300 } });

    const { expenses } = await readStored();
    expect(expenses).toEqual([{ amount: 300, source, drawer_session_id: source === "drawer" ? washerSessionId : null }]);
  });

  test.each([
    { workspace: "cashier", codes: [] },
    { workspace: "owner", codes: ["expenses.record"] },
    { workspace: "owner", codes: [] },
  ] as const)("$workspace with $codes is refused", async ({ workspace, codes }) => {
    const call = createAsWasher({ workspace, codes, body: { categoryId, amount: 300 } });

    await expect(call).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden" } });
  });

  test("refuses for the permission before it reads the body", async () => {
    const call = createAsWasher({ workspace: "owner", codes: ["expenses.record"], body: { amount: 0 } });

    await expect(call).rejects.toMatchObject({ statusCode: 403, body: { code: "auth.role_forbidden" } });
  });
});

test("a create behind a close answers 409 and writes no stock row", async () => {
  const held = await holdSession();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: closeDrawer, second: createWithRestock });

  const stored = await readStored();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "drawer.not_open" });
  expect(stored).toEqual({ expenses: [], entries: [] });
});

test("a close behind a create counts the expense", async () => {
  const held = await holdSession();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: createWithRestock, second: closeDrawer });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: 700, variance: 300 });
});

test("an expense insert that fails leaves no stock row", async () => {
  const { db } = seeded;

  await sql
    .raw("create function public.c_expense_failure() returns trigger language plpgsql as $$ begin raise exception 'planted expense failure'; end $$")
    .execute(db);

  await sql.raw("create trigger c_expense_failure before insert on public.expenses for each row execute function public.c_expense_failure()").execute(db);

  onTestFinished(async () => {
    await sql.raw("drop trigger if exists c_expense_failure on public.expenses").execute(db);
    await sql.raw("drop function if exists public.c_expense_failure()").execute(db);
  });

  const response = await createWithRestock();

  const stored = await readStored();
  expect(response.statusCode).toBe(500);
  expect(stored).toEqual({ expenses: [], entries: [] });
});

test("a quantity outside its column answers 500 and writes nothing", async () => {
  const response = await postAsCashier("create_expense", { categoryId, amount: 300, consumableId, qty: 10_000_000 });

  const stored = await readStored();
  expect(response.statusCode).toBe(500);
  expect(stored).toEqual({ expenses: [], entries: [] });
});

test("files the expense on the Manila day of the call, with its note and receipt", async () => {
  const { db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  const receiptFileId = randomUUID();
  await insertFile({ db, id: receiptFileId, uploadedBy: ownerId });
  const readBody = toBodyReader({ body: { categoryId, amount: 300, note: "  ice  ", receiptFileId } });

  const expense = await runHandler({ db, actorId: ownerId, now: new Date("2026-06-30T17:00:00Z"), run: (ctx) => createExpense(ctx, { readBody }) });

  expect(expense).toMatchObject({ date: "2026-07-01", createdAt: "2026-06-30T17:00:00.000Z", note: "ice", receiptFileId, paidBy: ownerId });
});

const REFERENCE = { code: "reference.not_found", message: "Referenced record not found." };
const NO_CONSUMABLE = { code: "reference.not_found", message: "Consumable not found.", details: { field: "consumableId" } };

test.each([
  { name: "an unknown category", changes: { categoryId: unknownId }, status: 422, error: { ...REFERENCE, details: { field: "categoryId" } } },
  { name: "an unknown file", changes: { receiptFileId: unknownId }, status: 422, error: { ...REFERENCE, details: { field: "receiptFileId" } } },
  { name: "an unknown consumable", changes: { consumableId: unknownId }, status: 422, error: NO_CONSUMABLE },
  {
    name: "an unknown category and file",
    changes: { categoryId: unknownId, receiptFileId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "categoryId" } },
  },
  {
    name: "an unknown category and consumable",
    changes: { categoryId: unknownId, consumableId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "categoryId" } },
  },
  {
    name: "an unknown file and consumable",
    changes: { receiptFileId: unknownId, consumableId: unknownId },
    status: 422,
    error: { ...REFERENCE, details: { field: "receiptFileId" } },
  },
  {
    name: "a bad body and no open drawer",
    changes: { amount: 0 },
    isDrawerClosed: true,
    status: 400,
    error: { code: "validation", details: { field: "amount" } },
  },
  {
    name: "no open drawer and an unknown category",
    changes: { categoryId: unknownId },
    isDrawerClosed: true,
    status: 409,
    error: { code: "drawer.not_open" },
  },
])("refuses $name and writes nothing", async ({ changes, isDrawerClosed, status, error }) => {
  if (isDrawerClosed) {
    await seeded.db.updateTable("drawer_sessions").set({ closed_at: "2026-01-02T00:00:00Z" }).where("id", "=", sessionId).execute();
  }

  const response = await postAsCashier("create_expense", { categoryId, amount: 300, consumableId, qty: 2, ...changes });

  const stored = await readStored();
  expect(response.statusCode).toBe(status);
  expect(response.json()).toMatchObject(error);
  expect(stored).toEqual({ expenses: [], entries: [] });
});
