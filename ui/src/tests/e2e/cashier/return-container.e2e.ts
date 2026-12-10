import type { TContainerReturnBody } from "@wrs/contract/container";

import { expect, test, type TSupabaseMock } from "../support/test.ts";

const ROGELIO = "00000000-0000-4000-8000-000300000014";

const ESTRELLA_PENDING = "cea12c0f-527e-4e97-8c48-68b26ada25bc";

function mockReturn(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_customers", "customers/list-cashier");
}

function mockQuote(supa: TSupabaseMock) {
  supa.rpc("quote_container_return", {
    fixture: "containers/return-quote-cashier",
    when: ({ body }: { body: TContainerReturnBody }) => body.lines.length === 1 && body.lines[0]?.containerType === "round" && body.lines[0].qty === 1,
  });
}

test.describe("Return container", () => {
  test.use({ user: "cashier" });

  test("shows what the picked customer holds and quotes the deposit refund", async ({ page, supa }) => {
    mockReturn(supa);
    mockQuote(supa);

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();

    await expect(page.getByTestId("return-customer")).toContainText("Rogelio Pascual");
    await expect(page.getByTestId("return-holding-round")).toContainText("Holding: 3");
    await expect(page.getByTestId("return-holding-slim")).toHaveCount(0);
    await expect(page.getByTestId("return-refund")).toHaveText("₱0.00");
    await expect(page.getByTestId("return-submit")).toBeDisabled();

    const qty = page.getByTestId("return-qty-round");

    await expect(qty.getByTestId("stepper-decrement")).toBeDisabled();
    await qty.getByTestId("stepper-increment").click();

    await expect(qty.getByTestId("stepper-value")).toHaveText("1");
    await expect(page.getByTestId("return-refund")).toHaveText("₱200.00");
    await expect(page.getByTestId("return-submit")).toBeEnabled();
    expect(supa.calls("quote_container_return")).toEqual([{ body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 1 }] } }]);
  });

  test("can not return more than the customer holds", async ({ page, supa }) => {
    mockReturn(supa);
    supa.rpc("quote_container_return", "containers/return-quote-cashier");

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();

    const qty = page.getByTestId("return-qty-round");

    for (let step = 0; step < 3; step++) {
      await qty.getByTestId("stepper-increment").click();
    }

    await expect(qty.getByTestId("stepper-value")).toHaveText("3");
    await expect(qty.getByTestId("stepper-increment")).toBeDisabled();
  });

  test("records the return, then asks for the next customer", async ({ page, supa }) => {
    mockReturn(supa);
    mockQuote(supa);
    supa.rpc("commit_container_return", "containers/return-commit-cashier");

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await page.getByTestId("return-qty-round").getByTestId("stepper-increment").click();
    await expect(page.getByTestId("return-refund")).toHaveText("₱200.00");
    await page.getByTestId("return-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("return-no-customer")).toBeVisible();
    await expect(page.getByTestId("customer-picker")).toBeVisible();
    expect(supa.calls("commit_container_return")).toEqual([{ body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 1 }] } }]);
  });

  test("keeps the customer and shows the error when the return is refused", async ({ page, supa, qaGuard }) => {
    mockReturn(supa);
    mockQuote(supa);
    supa.rpc("commit_container_return", "containers/return-commit-drawer-closed-multi");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/commit_container_return/ });

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await page.getByTestId("return-qty-round").getByTestId("stepper-increment").click();
    await expect(page.getByTestId("return-refund")).toHaveText("₱200.00");
    await page.getByTestId("return-submit").click();

    await expect(page.getByTestId("return-alert")).toHaveText("Open your drawer first.");
    await expect(page.getByTestId("return-customer")).toContainText("Rogelio Pascual");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("shows the quote error and blocks the return", async ({ page, supa, qaGuard }) => {
    mockReturn(supa);
    supa.rpc("quote_container_return", { status: 422, body: supa.fixture("quote_container_return", "containers/return-quote-over-held-cashier") });
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/quote_container_return/ });

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await page.getByTestId("return-qty-round").getByTestId("stepper-increment").click();

    await expect(page.getByTestId("return-quote-error")).toHaveText("Customer holds only 3 round container(s).");
    await expect(page.getByTestId("return-submit")).toBeDisabled();
  });

  test("says so when the customer holds no containers", async ({ page, supa }) => {
    mockReturn(supa);

    await page.goto("/cashier/return-container");
    await page.getByTestId(`customer-picker-result-${ESTRELLA_PENDING}`).click();

    await expect(page.getByTestId("return-no-holdings")).toContainText("This customer has no recorded container holdings.");
    await expect(page.getByTestId("return-submit")).toHaveCount(0);
    await page.getByTestId("return-pick-another").click();
    await expect(page.getByTestId("customer-picker")).toBeVisible();
  });

  test("asks for an open drawer when it is closed", async ({ page, supa }) => {
    mockReturn(supa);
    supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });

    await page.goto("/cashier/return-container");

    await expect(page.getByTestId("return-drawer-closed")).toContainText("Returns are recorded against your open drawer session.");
    await expect(page.getByTestId("return-go-drawer")).toBeVisible();
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockReturn(supa);
    supa.rpc("get_current_drawer", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_current_drawer/ });

    await page.goto("/cashier/return-container");
    await expect(page.getByTestId("return-error")).toContainText("Something went wrong.");

    supa.rpc("get_current_drawer", "drawer/current-cashier");
    await page.getByTestId("return-retry").click();

    await expect(page.getByTestId("return-no-customer")).toBeVisible();
  });
});
