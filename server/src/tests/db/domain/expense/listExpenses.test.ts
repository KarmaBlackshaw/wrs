import { randomUUID } from "node:crypto";
import type { TExpenseListQuery } from "@wrs/contract/expense";
import { afterAll, beforeAll, expect, test } from "vitest";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const list = async (query: TExpenseListQuery) => {
  const response = await postRpc({ app: seeded.app, cookies, fn: "list_expenses", payload: { query } });

  return response.json();
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const paidBy = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  const categoryId = randomUUID();
  await insertExpenseCategory({ db, id: categoryId, name: "Listing" });
  await db.deleteFrom("expenses").execute();

  const rows = [
    { amount: 100, date: "2026-05-31" },
    { amount: 200, date: "2026-06-01" },
    { amount: 400, date: "2026-06-30" },
    { amount: 800, date: "2026-07-01" },
    { amount: 1600, date: "2026-06-15", deletedAt: "2026-06-16T00:00:00Z" },
  ];
  await Promise.all(rows.map((row) => insertExpense({ db, id: randomUUID(), categoryId, paidBy, ...row })));
});

afterAll(async () => {
  await seeded.close();
});

test("totals every page, not the page shown", async () => {
  const page = await list({ page: 2, pageSize: 1 });

  expect(page).toMatchObject({ items: [{ amount: 400 }], total: 4, totals: { amount: 1500 } });
});

test("keeps the first and the last day of a month and nothing outside", async () => {
  const page = await list({ month: "2026-06" });

  expect(page).toMatchObject({ items: [{ date: "2026-06-30" }, { date: "2026-06-01" }], total: 2, totals: { amount: 600 } });
});
