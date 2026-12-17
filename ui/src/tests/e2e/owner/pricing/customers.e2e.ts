import type { TCustomerPricing } from "@wrs/contract/pricing";

import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { capturedFixture } from "../../support/capturedFixture.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

const VILLARUEL = "00000000-0000-4000-8000-000300000002";
const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const SLIM_REFILL = "00000000-0000-4000-8000-000400000002";

function mockAccount(supa: TSupabaseMock) {
  supa.rpc("get_customer", "customers/detail-villaruel");
  supa.rpc("list_deliveries", "delivery/customer-villaruel");
  supa.rpc("list_payments", "payment/customer-villaruel");
  supa.rpc("list_deposits", "deposit/customer-villaruel");
  supa.rpc("list_movements", "containers/movements-villaruel");
  supa.rpc("list_customer_ownerships", "customers/ownerships-villaruel");
  supa.rpc("list_attachments", "attachments/list-customer-villaruel");
  supa.rpc("get_customer_pricing", "customers/pricing-villaruel");
  supa.rpc("list_products", "products/list");
}

function withRoundSpecial(pricing: TCustomerPricing): TCustomerPricing {
  const [special] = pricing.prices;

  if (special == null) {
    return pricing;
  }

  return { ...pricing, prices: [...pricing.prices, { ...special, productId: ROUND_REFILL, productName: "Round Container Refill", amount: 3300 }] };
}

test.describe("Owner customer pricing card", () => {
  test.beforeEach(({ supa }) => {
    mockAccount(supa);
  });

  test("shows the special prices the customer has", async ({ page, supa }) => {
    await page.goto(`/owner/customers/${VILLARUEL}`);

    await expect(page.getByTestId("customer-pricing")).toBeVisible();

    const pricing = await capturedFixture(supa, "get_customer_pricing", "customers/pricing-villaruel");
    const [special] = pricing.prices;

    await expect(page.getByTestId(`customer-price-${special?.productId}`)).toHaveText(special?.productName ?? "");
    await expect(page.getByTestId(`cell-${special?.productId}-amount`)).toHaveText("₱28.00");
    await expect(page.getByTestId(`cell-${special?.productId}-effectiveFrom`)).toHaveText("1 Jan 2026");
    await expect(page.getByTestId("customer-prices-empty")).toHaveCount(0);
    expect(pricing.prices).toHaveLength(1);
    expect(supa.calls("get_customer_pricing")).toEqual([{ customer_id: VILLARUEL }]);
  });

  test("a customer without special prices says they pay the normal price", async ({ page, supa }) => {
    supa.rpc("get_customer_pricing", { fixture: "customers/pricing-villaruel", transform: (body) => ({ ...body, prices: [] }) });

    await page.goto(`/owner/customers/${VILLARUEL}`);

    await expect(page.getByTestId("customer-prices-empty")).toHaveText("No special prices. This customer pays the normal price.");
  });

  test("switching the customer type sends it, reloads the pricing and shows a toast", async ({ page, supa }) => {
    supa.rpc("set_customer_type", "customers/set-type-wholesale");

    await page.goto(`/owner/customers/${VILLARUEL}`);
    await expect(page.getByTestId("customer-pricing")).toBeVisible();

    await page.getByTestId("customer-type").getByTestId("segmented-control-retail").click();
    expect(supa.calls("set_customer_type")).toHaveLength(0);

    supa.rpc("get_customer_pricing", { fixture: "customers/pricing-villaruel", transform: (body) => ({ ...body, customerType: "wholesale" }) });
    await page.getByTestId("customer-type").getByTestId("segmented-control-wholesale").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Customer is now wholesale");
    expect(supa.calls("set_customer_type")).toEqual([{ customer_id: VILLARUEL, body: { customerType: "wholesale" } }]);
    expect(supa.calls("get_customer_pricing")).toHaveLength(2);
  });

  test("adding a special price needs a product and a price, sends them and lists the new row", async ({ page, supa }) => {
    supa.rpc("set_customer_price", "customers/set-price-add");

    await page.goto(`/owner/customers/${VILLARUEL}`);
    await expect(page.getByTestId("customer-pricing")).toBeVisible();
    await page.getByTestId("customer-price-add").click();

    await expect(page.getByTestId("customer-price-block-reason")).toHaveText("Pick a product.");
    await expect(page.getByTestId("customer-price-save")).toBeDisabled();

    await page.getByTestId("customer-price-product").click();
    await page.getByTestId(`select-option-${ROUND_REFILL}`).click();

    await expect(page.getByTestId("customer-price-form")).toContainText("Normal price ₱35.00");
    await expect(page.getByTestId("customer-price-block-reason")).toHaveText("Enter a price.");

    await page.getByTestId("customer-price-amount").fill("33");
    await expect(page.getByTestId("customer-price-block-reason")).toHaveCount(0);

    supa.rpc("get_customer_pricing", { fixture: "customers/pricing-villaruel", transform: withRoundSpecial });
    await page.getByTestId("customer-price-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Special price saved");
    await expect(page.getByTestId(`customer-price-${ROUND_REFILL}`)).toHaveText("Round Container Refill");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-amount`)).toHaveText("₱33.00");
    expect(supa.calls("set_customer_price")).toEqual([{ customer_id: VILLARUEL, body: { productId: ROUND_REFILL, amount: 3300 } }]);
  });

  test("changing a special price keeps the product fixed and sends the new amount", async ({ page, supa }) => {
    supa.rpc("set_customer_price", "customers/set-price-change");

    await page.goto(`/owner/customers/${VILLARUEL}`);
    await expect(page.getByTestId(`customer-price-${SLIM_REFILL}`)).toBeVisible();
    await runRowAction(page.getByTestId(`data-table-row-${SLIM_REFILL}`), "change");

    await expect(page.getByTestId("customer-price-product")).toBeDisabled();
    await expect(page.getByTestId("customer-price-product")).toContainText("Slim Container Refill");
    await expect(page.getByTestId("customer-price-amount")).toHaveValue("28");

    await page.getByTestId("customer-price-amount").fill("27");
    await page.getByTestId("customer-price-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Special price saved");
    expect(supa.calls("set_customer_price")).toEqual([{ customer_id: VILLARUEL, body: { productId: SLIM_REFILL, amount: 2700 } }]);
  });

  test("removing a special price asks first, then sends it and shows the empty list", async ({ page, supa }) => {
    supa.rpc("remove_customer_price", "customers/remove-price");

    await page.goto(`/owner/customers/${VILLARUEL}`);
    await expect(page.getByTestId(`customer-price-${SLIM_REFILL}`)).toBeVisible();
    await runRowAction(page.getByTestId(`data-table-row-${SLIM_REFILL}`), "remove");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Slim Container Refill goes back to the normal or wholesale price for this customer.");
    await page.getByTestId("confirm-dialog-cancel").click();

    expect(supa.calls("remove_customer_price")).toHaveLength(0);
    await expect(page.getByTestId(`customer-price-${SLIM_REFILL}`)).toBeVisible();

    supa.rpc("get_customer_pricing", { fixture: "customers/pricing-villaruel", transform: (body) => ({ ...body, prices: [] }) });
    await runRowAction(page.getByTestId(`data-table-row-${SLIM_REFILL}`), "remove");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Special price removed");
    await expect(page.getByTestId("customer-prices-empty")).toBeVisible();
    expect(supa.calls("remove_customer_price")).toEqual([{ customer_id: VILLARUEL, body: { productId: SLIM_REFILL } }]);
  });

  test("removing a price someone else already removed shows the server message and keeps the row", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/remove_customer_price/ });
    supa.rpc("remove_customer_price", "customers/remove-price-not-found");
    supa.rpc("get_customer_pricing", { fixture: "customers/pricing-villaruel", transform: withRoundSpecial });

    await page.goto(`/owner/customers/${VILLARUEL}`);
    await expect(page.getByTestId(`customer-price-${ROUND_REFILL}`)).toBeVisible();
    await runRowAction(page.getByTestId(`data-table-row-${ROUND_REFILL}`), "remove");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Customer price not found.");
    await expect(page.getByTestId(`customer-price-${ROUND_REFILL}`)).toBeVisible();
    expect(supa.calls("get_customer_pricing")).toHaveLength(1);
  });

  test("a failed pricing load shows the error text and no controls", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_customer_pricing/ });
    supa.rpc("get_customer_pricing", SERVER_ERROR);

    await page.goto(`/owner/customers/${VILLARUEL}`);

    await expect(page.getByTestId("customer-pricing-error")).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("customer-price-add")).toHaveCount(0);
    await expect(page.getByTestId("customer-type")).toHaveCount(0);
  });
});
