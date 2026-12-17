import type { TExpensePage } from "@wrs/contract/expense";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

const EXPENSE_NOTE_TOO_LONG = "x".repeat(256);

test.describe("Owner credit aging", () => {
  test("shows the outstanding credit by aging bucket", async ({ page, supa }) => {
    supa.rpc("get_credit_aging", "customers/credit-aging");

    await page.goto("/owner/money");
    await expect(page.getByTestId("credit-aging-total")).toBeVisible();

    const { buckets, grandTotal } = supa.fixture("get_credit_aging", "customers/credit-aging");
    const customer = buckets.flatMap(({ customers }) => customers)[0];

    expect(customer).toBeDefined();
    await expect(page.getByTestId("panel-title")).toHaveText("Money");
    await expect(page.getByTestId("credit-aging-total")).toHaveText(formatMoney(grandTotal));
    await expect(page.getByTestId(`cell-${customer?.id}-creditBalance`)).toHaveText(formatMoney(customer?.creditBalance ?? 0));
  });

  test("shows the empty state when no credit is outstanding", async ({ page, supa }) => {
    supa.rpc("get_credit_aging", { fixture: "customers/credit-aging", transform: (body) => ({ ...body, grandTotal: 0 }) });

    await page.goto("/owner/money");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No outstanding credit");
    await expect(page.getByTestId("credit-aging-total")).toHaveText("₱0.00");
  });
});

test.describe("Owner cash sessions", () => {
  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("lists the drawer sessions with their variance", async ({ page, supa }) => {
    supa.rpc("list_drawer_sessions", "drawer/sessions");
    supa.rpc("list_employee_options", "employees/options-cashier");

    await page.goto("/owner/money/cash-sessions");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const sessions = supa.fixture("list_drawer_sessions", "drawer/sessions");
    const closed = sessions.items.find(({ countedCash }) => countedCash != null);

    expect(closed).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${sessions.total} ${sessions.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${closed?.id}-cashier`)).toHaveText(closed?.cashierName ?? "");
    await expect(page.getByTestId(`cell-${closed?.id}-opening`)).toHaveText(formatMoney(closed?.openingCash ?? 0));
    await expect(page.getByTestId(`cell-${closed?.id}-counted`)).toHaveText(formatMoney(closed?.countedCash ?? 0));
    expect(supa.calls("list_employee_options")).toEqual([{ query: { permission: "sales.counter" } }]);
  });

  test("an open session shows Open instead of a count", async ({ page, supa }) => {
    supa.rpc("list_drawer_sessions", {
      fixture: "drawer/sessions",
      transform: (body) => ({ ...body, items: body.items.map((session) => ({ ...session, closedAt: null, countedCash: null, variance: null })) }),
    });

    supa.rpc("list_employee_options", "employees/options-cashier");

    await page.goto("/owner/money/cash-sessions");

    const [first] = supa.fixture("list_drawer_sessions", "drawer/sessions").items;

    await expect(page.getByTestId(`cell-${first?.id}-counted`)).toHaveText("Open");
    await expect(page.getByTestId(`cell-${first?.id}-variance`)).toHaveText("-");
  });

  test("shows the empty state when no session matches", async ({ page, supa }) => {
    supa.rpc("list_drawer_sessions", { fixture: "drawer/sessions", transform: (body) => ({ ...body, items: [], total: 0 }) });
    supa.rpc("list_employee_options", "employees/options-cashier");

    await page.goto("/owner/money/cash-sessions");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No cash sessions match");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_drawer_sessions/ });
    supa.rpc("list_drawer_sessions", SERVER_ERROR);
    supa.rpc("list_employee_options", "employees/options-cashier");

    await page.goto("/owner/money/cash-sessions");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_drawer_sessions", "drawer/sessions");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_drawer_sessions", "drawer/sessions").items;

    await expect(page.getByTestId(`data-table-row-${first?.id}`)).toBeVisible();
  });
});

test.describe("Owner expenses", () => {
  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("lists the month's expenses with the total", async ({ page, supa }) => {
    supa.rpc("list_expenses", "expenses/list");
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/money/expenses");
    await expect(page.getByTestId("expenses-total")).toBeVisible();

    const expenses = supa.fixture("list_expenses", "expenses/list");
    const [first] = expenses.items;

    expect(first).toBeDefined();
    await expect(page.getByTestId("expenses-total")).toHaveText(formatMoney(expenses.totals.amount));
    await expect(page.getByTestId(`cell-${first?.id}-category`)).toHaveText(first?.categoryName ?? "");
    await expect(page.getByTestId(`cell-${first?.id}-amount`)).toHaveText(formatMoney(first?.amount ?? 0));
    await expect(page.getByTestId(`cell-${first?.id}-paidBy`)).toContainText(first?.paidByName ?? "");
  });

  test("a restock expense names the consumable it restocked", async ({ page, supa }) => {
    const [consumable] = supa.fixture("list_consumables", "consumables/list");

    expect(consumable).toBeDefined();

    supa.rpc("list_expenses", {
      fixture: "expenses/list",
      transform: (body): TExpensePage => ({
        ...body,
        items: body.items.map((expense, index) => (index === 0 ? { ...expense, consumableId: consumable?.id ?? null, qty: 12 } : expense)),
      }),
    });

    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/money/expenses");

    const [first] = supa.fixture("list_expenses", "expenses/list").items;

    await expect(page.getByTestId(`cell-${first?.id}-paidBy`)).toContainText(`restocked 12 ${consumable?.unit}`);
  });

  test("Add expense saves the expense and reloads the list", async ({ page, supa }) => {
    supa.rpc("list_expenses", "expenses/list");
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");
    supa.rpc("create_expense", "expenses/create-owner");

    await page.goto("/owner/money/expenses");
    await expect(page.getByTestId("expenses-total")).toBeVisible();

    const category = supa.fixture("list_expense_categories", "expenses/categories").find(({ active }) => active);

    expect(category).toBeDefined();
    await page.getByTestId("owner-expenses-add").click();
    await page.getByTestId("expense-category").click();
    await page.getByTestId(`select-option-${category?.id}`).filter({ visible: true }).click();
    await page.getByTestId("expense-amount").fill("125.50");
    await page.getByTestId("expense-note").fill("[TEST] e2e expense");
    await page.getByTestId("expense-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("expense-save")).toBeHidden();
    expect(supa.calls("create_expense")).toEqual([{ body: { categoryId: category?.id, amount: 12550, note: "[TEST] e2e expense" } }]);
    await expect.poll(() => supa.calls("list_expenses").length).toBe(2);
  });

  test("Save stays disabled until an amount is entered", async ({ page, supa }) => {
    supa.rpc("list_expenses", "expenses/list");
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/money/expenses");
    await page.getByTestId("owner-expenses-add").click();

    await expect(page.getByTestId("expense-save")).toBeDisabled();
    await page.getByTestId("expense-amount").fill("0");
    await expect(page.getByTestId("expense-save")).toBeDisabled();
    await page.getByTestId("expense-amount").fill("1");
    await expect(page.getByTestId("expense-save")).toBeEnabled();
    expect(supa.calls("create_expense")).toEqual([]);
  });

  test("a rejected save shows the error inline and keeps the sheet open", async ({ page, supa, qaGuard }) => {
    supa.rpc("list_expenses", "expenses/list");
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");
    supa.rpc("create_expense", "expenses/create-note-too-long-owner");
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/create_expense/ });

    await page.goto("/owner/money/expenses");
    await expect(page.getByTestId("expenses-total")).toBeVisible();
    await page.getByTestId("owner-expenses-add").click();
    await page.getByTestId("expense-amount").fill("10");
    await page.getByTestId("expense-note").fill(EXPENSE_NOTE_TOO_LONG);
    await page.getByTestId("expense-save").click();

    await expect(page.getByTestId("expense-error")).toHaveText("Some fields are invalid.");
    await expect(page.getByTestId("expense-amount")).toHaveValue("10");
    await expect(page.getByTestId("expense-note")).toHaveValue(EXPENSE_NOTE_TOO_LONG);
  });

  test("shows the empty state and a zero total for a month with no expenses", async ({ page, supa }) => {
    supa.rpc("list_expenses", {
      fixture: "expenses/list",
      transform: (body): TExpensePage => ({ ...body, items: [], total: 0, totals: { amount: 0 } }),
    });

    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/money/expenses");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No expenses match");
    await expect(page.getByTestId("expenses-total")).toHaveText("₱0.00");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_expenses/ });
    supa.rpc("list_expenses", SERVER_ERROR);
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/money/expenses");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_expenses", "expenses/list");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId("expenses-total")).toBeVisible();
  });
});
