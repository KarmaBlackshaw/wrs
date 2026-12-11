import type { TWalkInSaleQuoteBody } from "@wrs/contract/sale";

import { expect, test, type TSupabaseMock } from "../support/test.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const SLIM_REFILL = "00000000-0000-4000-8000-000400000002";

const ROGELIO = "00000000-0000-4000-8000-000300000014";

const ESTRELLA = "00000000-0000-4000-8000-000300000005";

type TQuoteArgs = { body: TWalkInSaleQuoteBody };

function mockSell(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_products", "products/list-cashier");
  supa.rpc("list_customers", "customers/list-cashier");
}

function mockRefillQuotes(supa: TSupabaseMock) {
  for (const qty of [1, 2]) {
    supa.rpc("quote_walk_in_sale", {
      fixture: `sales/quote-refill-${qty}-cashier`,
      when: ({ body }: TQuoteArgs) =>
        body.customerId == null && body.paymentType === "cash" && body.lines.length === 1 && body.lines[0]?.qty === qty && body.lines[0].borrowed === 0,
    });
  }
}

test.describe("Walk-in sale", () => {
  test.use({ user: "cashier" });

  test("lists the active products with their prices and an empty total", async ({ page, supa }) => {
    mockSell(supa);

    await page.goto("/cashier/sell");

    await expect(page.getByTestId("sell-price-" + ROUND_REFILL)).toHaveText("₱35.00");
    await expect(page.getByTestId("sell-price-" + SLIM_REFILL)).toHaveText("₱30.00");
    await expect(page.getByTestId(`sell-product-${ROUND_REFILL}`)).toContainText("Round Container Refill");
    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("0");
    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-decrement")).toBeDisabled();
    await expect(page.getByTestId("sell-total")).toHaveText("₱0.00");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
  });

  test("shows No price set for a product without a price", async ({ page, supa }) => {
    mockSell(supa);

    supa.rpc("list_products", {
      fixture: "products/list-cashier",
      transform: (products) => products.map((product) => (product.id === SLIM_REFILL ? { ...product, currentPrice: null } : product)),
    });

    await page.goto("/cashier/sell");

    await expect(page.getByTestId(`sell-product-${SLIM_REFILL}`)).toContainText("No price set");
    await expect(page.getByTestId("sell-price-" + SLIM_REFILL)).toHaveCount(0);
  });

  test("updates the quoted total as the cashier steps the quantity", async ({ page, supa }) => {
    mockSell(supa);
    mockRefillQuotes(supa);

    await page.goto("/cashier/sell");

    const qty = page.getByTestId(`sell-qty-${ROUND_REFILL}`);

    await qty.getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    await expect(page.getByTestId("sell-confirm")).toBeEnabled();

    await qty.getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱70.00");

    await qty.getByTestId("stepper-decrement").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");

    await qty.getByTestId("stepper-decrement").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱0.00");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
    expect(supa.calls<"quote_walk_in_sale", TQuoteArgs>("quote_walk_in_sale").map(({ body }) => body.lines[0]?.qty)).toEqual([1, 2, 1]);
  });

  test("rapid stepper clicks settle on one quote with no errors", async ({ page, supa }) => {
    mockSell(supa);
    mockRefillQuotes(supa);

    await page.goto("/cashier/sell");
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").dblclick();

    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("2");
    await expect(page.getByTestId("sell-total")).toHaveText("₱70.00");
    await expect(page.getByTestId("sell-alert")).toHaveCount(0);

    const quotes = supa.calls<"quote_walk_in_sale", TQuoteArgs>("quote_walk_in_sale");

    expect(quotes.at(-1)?.body.lines[0]?.qty).toBe(2);
  });

  test("confirms the sale and clears the cart", async ({ page, supa }) => {
    mockSell(supa);
    mockRefillQuotes(supa);
    supa.rpc("create_walk_in_sale", "sales/create-cash-cashier");

    await page.goto("/cashier/sell");

    const qty = page.getByTestId(`sell-qty-${ROUND_REFILL}`);

    await qty.getByTestId("stepper-increment").click();
    await qty.getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱70.00");
    await page.getByTestId("sell-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("2× Round Container Refill: ₱70.00 Total: ₱70.00");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Sale saved");
    await expect(qty.getByTestId("stepper-value")).toHaveText("0");
    await expect(page.getByTestId("sell-total")).toHaveText("₱0.00");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();

    expect(supa.calls("create_walk_in_sale")).toEqual([
      { body: { lines: [{ productId: ROUND_REFILL, qty: 2, borrowed: 0, returned: 0 }], paymentType: "cash" } },
    ]);
  });

  test("cancelling the confirmation leaves the cart and sends nothing", async ({ page, supa }) => {
    mockSell(supa);
    mockRefillQuotes(supa);

    await page.goto("/cashier/sell");
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    await page.getByTestId("sell-confirm").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    expect(supa.calls("create_walk_in_sale")).toEqual([]);
  });

  test("keeps the cart and shows the error when the sale is refused", async ({ page, supa, qaGuard }) => {
    mockSell(supa);
    mockRefillQuotes(supa);
    supa.rpc("create_walk_in_sale", "sales/create-drawer-closed-multi");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_walk_in_sale/ });

    await page.goto("/cashier/sell");
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    await page.getByTestId("sell-confirm").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("sell-alert")).toHaveText("Open your drawer first.");
    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("1");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("blocks the sale and says why when the customer cannot buy on credit", async ({ page, supa }) => {
    mockSell(supa);

    supa.rpc("quote_walk_in_sale", {
      fixture: "sales/quote-refill-1-credit-not-enabled-cashier",
      when: ({ body }: TQuoteArgs) => body.customerId === ESTRELLA && body.paymentType === "credit",
    });

    await page.goto("/cashier/sell");
    await page.getByTestId("sell-select-customer").click();
    await page.getByTestId(`customer-picker-result-${ESTRELLA}`).click();
    await expect(page.getByTestId("sell-customer")).toContainText("Estrella Manalo");
    await page.getByTestId("sell-payment").getByTestId("segmented-control-credit").click();
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("sell-total")).toHaveText("₱33.00");
    await expect(page.getByTestId("sell-alert")).toHaveText("Credit is not enabled for this customer.");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
  });

  test("shows the BE error when containers are borrowed without a customer", async ({ page, supa, qaGuard }) => {
    mockSell(supa);
    mockRefillQuotes(supa);

    supa.rpc("quote_walk_in_sale", {
      fixture: "sales/quote-borrowed-no-customer-cashier",
      when: ({ body }: TQuoteArgs) => body.customerId == null && body.lines[0]?.borrowed === 1,
    });

    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/quote_walk_in_sale/ });

    await page.goto("/cashier/sell");
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    await page.getByTestId(`sell-borrowed-${ROUND_REFILL}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("sell-alert")).toHaveText("Pick a customer for a credit sale, a deposit or containers.");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
  });

  test("adds the deposit to the total when a customer borrows a container", async ({ page, supa }) => {
    mockSell(supa);

    supa.rpc("quote_walk_in_sale", {
      fixture: "sales/quote-refill-1-rogelio-cashier",
      when: ({ body }: TQuoteArgs) => body.customerId === ROGELIO && body.lines[0]?.qty === 1 && body.lines[0].borrowed === 0,
    });

    supa.rpc("quote_walk_in_sale", {
      fixture: "sales/quote-refill-1-borrowed-rogelio-cashier",
      when: ({ body }: TQuoteArgs) => body.customerId === ROGELIO && body.lines[0]?.qty === 1 && body.lines[0].borrowed === 1,
    });

    await page.goto("/cashier/sell");
    await page.getByTestId("sell-select-customer").click();
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await expect(page.getByTestId("sell-customer")).toContainText("Rogelio Pascual");
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await expect(page.getByTestId("sell-total")).toHaveText("₱35.00");
    await expect(page.getByTestId("sell-deposit-due")).toHaveCount(0);
    await page.getByTestId(`sell-borrowed-${ROUND_REFILL}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("sell-deposit-due")).toHaveText("₱200.00");
    await expect(page.getByTestId("sell-deposit-method")).toBeVisible();
    await page.getByTestId("sell-confirm").click();
    await expect(page.getByTestId("confirm-dialog-message")).toContainText("Deposit: ₱200.00");
  });

  test("sends the cashier to the drawer when it is closed", async ({ page, supa }) => {
    mockSell(supa);
    supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/cashier/sell");

    await expect(page.getByTestId("sell-drawer-closed")).toContainText("Sales are recorded against your open drawer session.");
    await expect(page.getByTestId("sell-total")).toHaveCount(0);
    await page.getByTestId("sell-go-drawer").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockSell(supa);
    supa.rpc("get_current_drawer", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_current_drawer/ });

    await page.goto("/cashier/sell");
    await expect(page.getByTestId("sell-error")).toContainText("Something went wrong.");

    supa.rpc("get_current_drawer", "drawer/current-cashier");
    await page.getByTestId("sell-retry").click();

    await expect(page.getByTestId("sell-total")).toHaveText("₱0.00");
  });
});
