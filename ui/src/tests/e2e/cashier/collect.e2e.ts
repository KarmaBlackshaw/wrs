import type { Page } from "@playwright/test";
import type { TCustomerListQuery } from "@wrs/contract/customer";

import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { pressDigits } from "./numberPad.ts";

const ROGELIO = "00000000-0000-4000-8000-000300000014";

const BIENVENIDO = "00000000-0000-4000-8000-000300000006";

function mockCollect(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_customers", "customers/owing-cashier");
}

async function pickRogelio(page: Page) {
  await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
  await expect(page.getByTestId("collect-customer")).toContainText("Rogelio Pascual");
}

test.describe("Collect payment", () => {
  test.use({ user: "cashier" });

  test("lists the customers who owe and shows the picked customer's balance", async ({ page, supa }) => {
    mockCollect(supa);

    await page.goto("/cashier/collect");

    await expect(page.getByTestId("customer-picker")).toBeVisible();
    await expect(page.getByTestId(`customer-picker-result-${ROGELIO}`)).toContainText("Rogelio Pascual");
    await expect(page.getByTestId(`customer-picker-result-${BIENVENIDO}`)).toContainText("Bienvenido Torres");
    await pickRogelio(page);

    await expect(page.getByTestId("customer-picker")).toBeHidden();
    await expect(page.getByTestId("collect-balance")).toHaveText("₱420.00");
    await expect(page.getByTestId("collect-aging")).toHaveText("Current");
    await expect(page.getByTestId("collect-submit")).toBeDisabled();
  });

  test("searches the customers by name and says when nothing matches", async ({ page, supa }) => {
    mockCollect(supa);

    supa.rpc("list_customers", {
      fixture: "customers/owing-cashier",
      when: ({ query }: { query: TCustomerListQuery }) => query.q === "Torres",
      transform: (body) => ({ ...body, items: body.items.filter(({ lastName }) => lastName === "Torres"), total: 1 }),
    });

    supa.rpc("list_customers", {
      fixture: "customers/owing-cashier",
      when: ({ query }: { query: TCustomerListQuery }) => query.q === "zzz",
      transform: (body) => ({ ...body, items: [], total: 0 }),
    });

    await page.goto("/cashier/collect");
    await expect(page.getByTestId(`customer-picker-result-${ROGELIO}`)).toBeVisible();

    await page.getByTestId("customer-picker-search").fill("Torres");
    await expect(page.getByTestId(`customer-picker-result-${BIENVENIDO}`)).toBeVisible();
    await expect(page.getByTestId(`customer-picker-result-${ROGELIO}`)).toHaveCount(0);

    await page.getByTestId("customer-picker-search").fill("zzz");
    await expect(page.getByTestId("customer-picker-empty")).toHaveText("No matching customers");
  });

  test("records a payment and refreshes the balance", async ({ page, supa }) => {
    mockCollect(supa);
    supa.rpc("create_payment", "payments/create-cashier");

    await page.goto("/cashier/collect");
    await pickRogelio(page);

    supa.rpc("get_customer", {
      fixture: "customers/detail-rogelio-cashier",
      transform: (customer) => ({ ...customer, creditBalance: customer.creditBalance - 10000 }),
    });

    await pressDigits(page.getByTestId("collect-pad"), "10000");
    await expect(page.getByTestId("collect-pad").getByTestId("money-pad-value")).toHaveText("₱100.00");
    await expect(page.getByTestId("collect-submit")).toBeEnabled();
    await page.getByTestId("collect-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Payment recorded");
    await expect(page.getByTestId("collect-balance")).toHaveText("₱320.00");
    await expect(page.getByTestId("collect-pad").getByTestId("money-pad-value")).toHaveText("₱0.00");
    await expect(page.getByTestId("collect-submit")).toBeDisabled();
    expect(supa.calls("create_payment")).toEqual([{ body: { customerId: ROGELIO, amount: 10000, method: "cash" } }]);
  });

  test("fills the whole balance from the suggestion and caps a larger amount at the balance", async ({ page, supa }) => {
    mockCollect(supa);

    await page.goto("/cashier/collect");
    await pickRogelio(page);

    const pad = page.getByTestId("collect-pad");

    await expect(pad.getByTestId("money-pad-suggestion")).toHaveText("Use ₱420.00");
    await pad.getByTestId("money-pad-suggestion").click();
    await expect(pad.getByTestId("money-pad-value")).toHaveText("₱420.00");
    await expect(page.getByTestId("collect-submit")).toBeEnabled();

    await pad.getByTestId("number-pad-key-clear").click();
    await pressDigits(pad, "50000");
    await expect(pad.getByTestId("money-pad-value")).toHaveText("₱420.00");
  });

  test("keeps the amount and shows the error when the payment is refused", async ({ page, supa, qaGuard }) => {
    mockCollect(supa);
    supa.rpc("create_payment", "payments/create-drawer-closed-multi");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_payment/ });

    await page.goto("/cashier/collect");
    await pickRogelio(page);
    await pressDigits(page.getByTestId("collect-pad"), "10000");
    await page.getByTestId("collect-submit").click();

    await expect(page.getByTestId("collect-alert")).toHaveText("Open your drawer first.");
    await expect(page.getByTestId("collect-pad").getByTestId("money-pad-value")).toHaveText("₱100.00");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("closing the picker leaves the empty state with a way back", async ({ page, supa }) => {
    mockCollect(supa);

    await page.goto("/cashier/collect");
    await expect(page.getByTestId("customer-picker")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(page.getByTestId("collect-no-customer")).toContainText("Search for a customer to collect their payment.");
    await page.getByTestId("collect-select-customer").click();
    await expect(page.getByTestId("customer-picker")).toBeVisible();
  });

  test("asks for an open drawer when it is closed", async ({ page, supa }) => {
    mockCollect(supa);
    supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });

    await page.goto("/cashier/collect");

    await expect(page.getByTestId("collect-drawer-closed")).toContainText("Payments are recorded against your open drawer session.");
    await expect(page.getByTestId("collect-go-drawer")).toBeVisible();
    await expect(page.getByTestId("customer-picker")).toHaveCount(0);
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockCollect(supa);
    supa.rpc("get_current_drawer", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_current_drawer/ });

    await page.goto("/cashier/collect");
    await expect(page.getByTestId("collect-error")).toContainText("Something went wrong.");

    supa.rpc("get_current_drawer", "drawer/current-cashier");
    await page.getByTestId("collect-retry").click();

    await expect(page.getByTestId("collect-no-customer")).toBeVisible();
  });
});
