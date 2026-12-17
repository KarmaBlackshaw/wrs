import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { pressDigits } from "./numberPad.ts";

const FUEL = "00000000-0000-4000-8000-000800000004";

const CAP = "00000000-0000-4000-8000-000500000001";

function mockHome(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_consumables", "consumables/list");
  supa.rpc("list_expense_categories", "expenses/categories-cashier");
}

function mockClosed(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });
}

test.describe("Drawer session", () => {
  test.use({ user: "cashier" });

  test("shows the open drawer with its cash breakdown", async ({ page, supa }) => {
    mockHome(supa);

    await page.goto("/cashier");

    await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Opened 11 Dec 2026, 5:27 AM");
    await expect(page.getByTestId("drawer-stat-Opening cash")).toContainText("₱2,000.00");
    await expect(page.getByTestId("drawer-stat-Walk-in cash")).toContainText("₱1,140.00");
    await expect(page.getByTestId("drawer-stat-Deposits")).toContainText("₱0.00");
    await expect(page.getByTestId("drawer-stat-Collections")).toContainText("₱311.00");
    await expect(page.getByTestId("drawer-stat-Rider remittances")).toContainText("₱105.00");
    await expect(page.getByTestId("drawer-stat-Drawer expenses")).toContainText("₱0.00");
    await expect(page.getByTestId("drawer-stat-Deposit refunds")).toContainText("₱200.00");
    await expect(page.getByTestId("drawer-stat-Void refunds")).toContainText("₱0.00");
    await expect(page.getByTestId("drawer-stat-Expected cash")).toContainText("₱3,356.00");
    await expect(page.getByTestId("drawer-expenses")).toContainText("None recorded yet.");
    await expect(page.getByTestId("cashier-drawer-collect")).toBeVisible();
    await expect(page.getByTestId("cashier-drawer-return-container")).toBeVisible();
    await expect(page.getByTestId("cashier-drawer-record-expense")).toBeVisible();
    await expect(page.getByTestId("cashier-drawer-close")).toBeVisible();
  });

  test("shows the closed drawer with only the Open drawer action", async ({ page, supa }) => {
    mockHome(supa);
    mockClosed(supa);

    await page.goto("/cashier");

    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Drawer is closed");
    await expect(page.getByTestId("drawer-closed")).toContainText("Open the drawer with a starting cash count to begin the day.");
    await expect(page.getByTestId("drawer-open")).toBeVisible();
    await expect(page.getByTestId("cashier-drawer-collect")).toHaveCount(0);
    await expect(page.getByTestId("cashier-drawer-record-expense")).toHaveCount(0);
    await expect(page.getByTestId("cashier-drawer-close")).toHaveCount(0);
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockHome(supa);
    supa.rpc("get_current_drawer", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_current_drawer/ });

    await page.goto("/cashier");

    await expect(page.getByTestId("drawer-error")).toContainText("Something went wrong.");
    await expect(page.getByTestId("drawer-status")).toHaveCount(0);

    supa.rpc("get_current_drawer", "drawer/current-cashier");
    await page.getByTestId("drawer-retry").click();

    await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    await expect(page.getByTestId("drawer-error")).toHaveCount(0);
  });

  test("opens the drawer with the starting cash", async ({ page, supa }) => {
    mockHome(supa);
    mockClosed(supa);
    supa.rpc("open_drawer", "drawer/open-ok-multi");

    await page.goto("/cashier");
    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");

    supa.rpc("get_current_drawer", "drawer/current-cashier");
    await page.getByTestId("drawer-open").click();
    await expect(page.getByTestId("drawer-open-sheet")).toBeVisible();
    const pad = page.getByTestId("drawer-open-pad");

    await expect(pad.getByTestId("money-pad-value")).toHaveText("₱0.00");
    await pressDigits(pad, "50000");
    await expect(pad.getByTestId("money-pad-value")).toHaveText("₱500.00");
    await page.getByTestId("drawer-open-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("drawer-open-sheet")).toBeHidden();
    await expect(page.getByTestId("drawer-status")).toHaveText("Open");
    expect(supa.calls("open_drawer")).toEqual([{ body: { openingCash: 50000 } }]);
  });

  test("keeps the open sheet and shows the error when a drawer is already open", async ({ page, supa, qaGuard }) => {
    mockHome(supa);
    mockClosed(supa);
    supa.rpc("open_drawer", "drawer/open-exists-cashier");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/open_drawer/ });

    await page.goto("/cashier");
    await page.getByTestId("drawer-open").click();
    await pressDigits(page.getByTestId("drawer-open-pad"), "50000");
    await page.getByTestId("drawer-open-submit").click();

    await expect(page.getByTestId("drawer-open-error")).toHaveText("You already have an open drawer.");
    await expect(page.getByTestId("drawer-open-sheet")).toBeVisible();
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
  });
});

test.describe("Drawer expense", () => {
  test.use({ user: "cashier" });

  test("records an expense and lists it", async ({ page, supa }) => {
    mockHome(supa);
    supa.rpc("create_expense", "expenses/create-cashier");

    await page.goto("/cashier");
    await expect(page.getByTestId("drawer-status")).toHaveText("Open");

    const expense = supa.fixture("create_expense", "expenses/create-cashier");

    supa.rpc("get_current_drawer", {
      fixture: "drawer/current-cashier",
      transform: (body) => {
        if (body == null) {
          return body;
        }

        const drawerExpenses = body.breakdown.drawerExpenses + expense.amount;

        return {
          ...body,
          expenses: [expense],
          breakdown: { ...body.breakdown, drawerExpenses, expected: body.breakdown.expected - expense.amount },
        };
      },
    });

    await page.getByTestId("cashier-drawer-record-expense").click();
    await expect(page.getByTestId("drawer-expense-sheet")).toBeVisible();
    await expect(page.getByTestId("drawer-expense-category")).toHaveText("Consumables");
    await page.getByTestId("drawer-expense-category").click();
    await page.getByTestId(`select-option-${FUEL}`).click();
    await expect(page.getByTestId("drawer-expense-category")).toHaveText("Fuel");
    await pressDigits(page.getByTestId("drawer-expense-pad"), "15000");
    await page.getByTestId("drawer-expense-note").fill("Delivery fuel");
    await page.getByTestId("drawer-expense-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("drawer-expense-sheet")).toBeHidden();
    await expect(page.getByTestId(`data-table-row-${expense.id}`)).toBeVisible();
    await expect(page.getByTestId(`cell-${expense.id}-categoryName`)).toHaveText("Fuel");
    await expect(page.getByTestId(`cell-${expense.id}-note`)).toHaveText("Delivery fuel");
    await expect(page.getByTestId(`cell-${expense.id}-amount`)).toHaveText("₱150.00");
    await expect(page.getByTestId("drawer-stat-Drawer expenses")).toContainText("₱150.00");
    await expect(page.getByTestId("drawer-stat-Expected cash")).toContainText("₱3,206.00");
    expect(supa.calls("create_expense")).toEqual([{ body: { categoryId: FUEL, amount: 15000, note: "Delivery fuel" } }]);
  });

  test("blocks Save until the expense has an amount", async ({ page, supa }) => {
    mockHome(supa);

    await page.goto("/cashier");
    await page.getByTestId("cashier-drawer-record-expense").click();

    const pad = page.getByTestId("drawer-expense-pad");

    await expect(page.getByTestId("drawer-expense-submit")).toBeDisabled();
    await pressDigits(pad, "5");
    await expect(page.getByTestId("drawer-expense-submit")).toBeEnabled();
    await pad.getByTestId("number-pad-key-clear").click();
    await expect(page.getByTestId("drawer-expense-submit")).toBeDisabled();
    expect(supa.calls("create_expense")).toEqual([]);
  });

  test("restocking a consumable needs a quantity and tells the cashier it restocked", async ({ page, supa }) => {
    mockHome(supa);
    supa.rpc("create_expense", "expenses/create-restock-cashier");

    await page.goto("/cashier");
    await page.getByTestId("cashier-drawer-record-expense").click();
    await expect(page.getByTestId("drawer-expense-qty")).toHaveCount(0);
    await pressDigits(page.getByTestId("drawer-expense-pad"), "20000");
    await page.getByTestId("drawer-expense-consumable").click();
    await page.getByTestId(`select-option-${CAP}`).click();

    await expect(page.getByTestId("drawer-expense-qty")).toBeVisible();
    await expect(page.getByTestId("drawer-expense-submit")).toBeDisabled();
    await page.getByTestId("drawer-expense-qty").fill("100");
    await expect(page.getByTestId("drawer-expense-submit")).toBeEnabled();
    await page.getByTestId("drawer-expense-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved, consumable restocked");

    expect(supa.calls("create_expense")).toEqual([
      { body: { categoryId: "00000000-0000-4000-8000-000800000001", amount: 20000, consumableId: CAP, qty: 100 } },
    ]);
  });
});

test.describe("Close drawer", () => {
  test.use({ user: "cashier" });

  test("closes the drawer with a count that matches the expected cash", async ({ page, supa }) => {
    mockHome(supa);
    supa.rpc("close_drawer", "drawer/close-ok-cashier");

    await page.goto("/cashier");
    await page.getByTestId("cashier-drawer-close").click();

    await expect(page.getByTestId("drawer-close-sheet")).toBeVisible();
    await expect(page.getByTestId("drawer-close-expected")).toHaveText("₱3,356.00");
    await expect(page.getByTestId("drawer-close-variance")).toHaveText("Short ₱3,356.00");

    mockClosed(supa);
    await page.getByTestId("drawer-close-pad").getByTestId("money-pad-suggestion").click();
    await expect(page.getByTestId("drawer-close-variance")).toHaveText("Matches");
    await page.getByTestId("drawer-close-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("drawer-close-sheet")).toBeHidden();
    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
    expect(supa.calls("close_drawer")).toEqual([{ body: { countedCash: 335600 } }]);
  });

  test("shows the variance as the count moves around the expected cash", async ({ page, supa }) => {
    mockHome(supa);

    await page.goto("/cashier");
    await page.getByTestId("cashier-drawer-close").click();

    const pad = page.getByTestId("drawer-close-pad");

    await pressDigits(pad, "335500");
    await expect(page.getByTestId("drawer-close-variance")).toHaveText("Short ₱1.00");
    await pad.getByTestId("number-pad-key-backspace").click();
    await expect(page.getByTestId("drawer-close-variance")).toHaveText("Short ₱3,020.50");
    await pad.getByTestId("number-pad-key-clear").click();
    await pressDigits(pad, "335700");
    await expect(page.getByTestId("drawer-close-variance")).toHaveText("Over ₱1.00");
    expect(supa.calls("close_drawer")).toEqual([]);
  });

  test("keeps the sheet and shows the error when the drawer is no longer open", async ({ page, supa, qaGuard }) => {
    mockHome(supa);
    supa.rpc("close_drawer", "drawer/close-not-open-multi");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/close_drawer/ });

    await page.goto("/cashier");
    await page.getByTestId("cashier-drawer-close").click();
    await page.getByTestId("drawer-close-pad").getByTestId("money-pad-suggestion").click();
    await page.getByTestId("drawer-close-submit").click();

    await expect(page.getByTestId("drawer-close-error")).toHaveText("Open your drawer first.");
    await expect(page.getByTestId("drawer-close-sheet")).toBeVisible();
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });
});
