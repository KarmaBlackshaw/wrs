import { afterAll, beforeAll, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../support/builtinRoleIds.ts";
import { clearReportData } from "../support/clearReportData.ts";
import { insertEmployee } from "../support/insertEmployee.ts";
import { insertExpense } from "../support/insertExpense.ts";
import { insertExpenseCategory } from "../support/insertExpenseCategory.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postRpc } from "../support/postRpc.ts";
import { toReportId } from "../support/toReportId.ts";

const QUERY = { from: "2026-06-10", to: "2026-06-10" };

let opened: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const post = (payload: object) => postRpc({ app: opened.app, fn: "report_csv", cookies, payload });

beforeAll(async () => {
  opened = await openSeededApp();
  const { app, db } = opened;
  const categoryId = toReportId(40);
  const paidBy = toReportId(41);
  await clearReportData(db);
  await insertExpenseCategory({ db, id: categoryId, name: "Ice, salt" });
  await insertEmployee({ db, id: paidBy, roleId: BUILTIN_ROLE_IDS.cashier, firstName: "José", lastName: "Peña" });
  await insertExpense({ db, id: toReportId(601), categoryId, paidBy, amount: 5, date: QUERY.from, note: "Niño ✓" });
  cookies = await logInCookies({ app, username: "owner" });
});

afterAll(async () => {
  await opened.close();
});

test("sends the CSV as one JSON string in UTF-8", async () => {
  const response = await post({ slug: "expenses", query: QUERY });

  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toBe("application/json; charset=utf-8");
  expect(response.json()).toBe('Date,Category,Amount,Paid by,Source,Note\r\n2026-06-10,"Ice, salt",0.05,José Peña,Owner,Niño ✓\r\n');
});

test.each([
  {
    title: "a text as query",
    payload: { slug: "expenses", query: "2026-06-10" },
    status: 400,
    body: { code: "validation", message: "Some fields are invalid.", details: { field: "query" } },
  },
  {
    title: "an unknown report",
    payload: { slug: "nope" },
    status: 404,
    body: { code: "not_found", message: "Report not found.", details: { slug: "nope" } },
  },
  {
    title: "a number as slug",
    payload: { slug: 1 },
    status: 404,
    body: { code: "not_found", message: "Report not found.", details: { slug: "1" } },
  },
  { title: "no slug", payload: {}, status: 400, body: { code: "validation", message: "The request is invalid." } },
  { title: "an extra key", payload: { slug: "sales", other: 1 }, status: 400, body: { code: "validation", message: "The request is invalid." } },
])("answers $status for $title", async ({ payload, status, body }) => {
  const response = await post(payload);

  expect(response.statusCode).toBe(status);
  expect(response.json()).toEqual(body);
});
