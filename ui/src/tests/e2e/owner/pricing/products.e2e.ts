import type { Page } from "@playwright/test";
import type { TProduct } from "@wrs/contract/product";

import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { capturedFixture } from "../../support/capturedFixture.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const WATER_500 = "00000000-0000-4000-8000-000400000005";
const WATER_1L = "00000000-0000-4000-8000-004700000001";
const WATER_350 = "00000000-0000-4000-8000-004700000002";

const NEXT_PRICE_DAY = "2026-12-20";
const NEXT_PRICE_AT = "2026-12-19T16:00:00.000Z";

function rowOf(page: Page, id: string) {
  return page.getByTestId(`data-table-row-${id}`);
}

test.describe("Owner product pricing", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_products", "products/list");
  });

  test("a variation shows its pill and only a parent product can add variations", async ({ page, supa }) => {
    await page.goto("/owner/inventory");

    const products = await capturedFixture(supa, "list_products", "products/list");
    const variation = products.find(({ id }) => id === WATER_1L);

    await expect(page.getByTestId(`inventory-product-${WATER_1L}`)).toContainText(`${variation?.name}Variation`);
    await expect(page.getByTestId(`inventory-product-${WATER_500}`)).not.toContainText("Variation");
    await expect(page.getByTestId(`cell-${WATER_1L}-price`)).toHaveText("₱25.00");

    for (const action of ["edit", "history", "change-price", "wholesale-prices", "add-variation"]) {
      await expect(rowOf(page, WATER_500).getByTestId(`row-actions-item-${action}`)).toBeAttached();
    }

    for (const action of ["edit", "history", "change-price", "wholesale-prices"]) {
      await expect(rowOf(page, WATER_1L).getByTestId(`row-actions-item-${action}`)).toBeAttached();
    }

    await expect(rowOf(page, WATER_1L).getByTestId("row-actions-item-add-variation")).toHaveCount(0);
  });

  test("changing a price asks for an amount and a date, sends them and shows the upcoming price", async ({ page, supa }) => {
    supa.rpc("create_price", "products/create-price");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "change-price");

    await expect(page.getByTestId("product-price-block-reason")).toHaveText("Enter a price above zero.");
    await expect(page.getByTestId("product-price-save")).toBeDisabled();

    await page.getByTestId("product-price-amount").fill("0");
    await expect(page.getByTestId("product-price-block-reason")).toHaveText("Enter a price above zero.");

    await page.getByTestId("product-price-amount").fill("36");
    await page.getByTestId("product-price-effective-from").fill("");
    await expect(page.getByTestId("product-price-block-reason")).toHaveText("Pick an effective date.");
    await expect(page.getByTestId("product-price-save")).toBeDisabled();

    await page.getByTestId("product-price-effective-from").fill(NEXT_PRICE_DAY);
    await expect(page.getByTestId("product-price-block-reason")).toHaveCount(0);

    supa.rpc("list_products", {
      fixture: "products/list",
      transform: (body: TProduct[]) =>
        body.map((product) => (product.id === ROUND_REFILL ? { ...product, upcomingPrices: [{ amount: 3600, effectiveFrom: NEXT_PRICE_AT }] } : product)),
    });

    await page.getByTestId("product-price-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-price`)).toContainText("₱35.00");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-price`)).toContainText("₱36.00 from 20 Dec 2026");
    expect(supa.calls("create_price")).toEqual([{ product_id: ROUND_REFILL, body: { amount: 3600, effectiveFrom: NEXT_PRICE_AT } }]);
    expect(supa.calls("list_products")).toContainEqual({ query: {} });
  });

  test("editing a product sends the new name with its kind, container and active flag", async ({ page, supa }) => {
    supa.rpc("update_product", "products/update");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "edit");

    await expect(page.getByTestId("product-edit-name")).toHaveValue("Round Container Refill");
    await expect(page.getByTestId("product-edit-block-reason")).toHaveCount(0);

    await page.getByTestId("product-edit-name").fill("   ");
    await expect(page.getByTestId("product-edit-block-reason")).toHaveText("Enter a product name.");
    await expect(page.getByTestId("product-edit-save")).toBeDisabled();

    await page.getByTestId("product-edit-name").fill("Round Container Refill 2");
    await page.getByTestId("product-edit-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");

    expect(supa.calls("update_product")).toEqual([
      { id: ROUND_REFILL, body: { name: "Round Container Refill 2", kind: "refill", containerType: "round", active: true } },
    ]);
  });

  test("editing a variation changes its label, and a label already used shows the server message and keeps the sheet", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/update_product/ });
    supa.rpc("update_product", "products/update-variation-duplicate-label");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, WATER_350)).toBeVisible();
    await runRowAction(rowOf(page, WATER_350), "edit");

    await expect(page.getByTestId("product-edit-variation-label")).toHaveValue("350mL");
    await expect(page.getByTestId("product-edit-name")).toHaveCount(0);

    await page.getByTestId("product-edit-variation-label").fill("");
    await expect(page.getByTestId("product-edit-block-reason")).toHaveText("Enter a variation label.");
    await expect(page.getByTestId("product-edit-save")).toBeDisabled();

    await page.getByTestId("product-edit-variation-label").fill("1L");
    await page.getByTestId("product-edit-save").click();

    await expect(page.getByTestId("product-edit-error")).toHaveText("This product already has a variation with that label.");
    await expect(page.getByTestId("product-edit-variation-label")).toHaveValue("1L");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
    expect(supa.calls("update_product")).toEqual([{ id: WATER_350, body: { variationLabel: "1L", kind: "bottled", containerType: null, active: true } }]);
  });

  test("adding a variation needs a label and a price, sends them and refreshes the list", async ({ page, supa }) => {
    supa.rpc("create_variation", "products/create-variation");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, WATER_500)).toBeVisible();
    await runRowAction(rowOf(page, WATER_500), "add-variation");

    await expect(page.getByTestId("product-variation-block-reason")).toHaveText("Enter a variation label.");
    await expect(page.getByTestId("product-variation-save")).toBeDisabled();
    await expect(page.getByTestId("product-variation-price")).toHaveValue("15");

    await page.getByTestId("product-variation-label").fill("   ");
    await expect(page.getByTestId("product-variation-block-reason")).toHaveText("Enter a variation label.");

    await page.getByTestId("product-variation-label").fill("2L");
    await page.getByTestId("product-variation-price").fill("");
    await expect(page.getByTestId("product-variation-block-reason")).toHaveText("Enter a price above zero.");

    await page.getByTestId("product-variation-price").fill("20");
    await expect(page.getByTestId("product-variation-block-reason")).toHaveCount(0);
    await page.getByTestId("product-variation-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Variation added");
    expect(supa.calls("create_variation")).toEqual([{ product_id: WATER_500, body: { label: "2L", price: 2000 } }]);
    expect(supa.calls("list_products").filter((args) => JSON.stringify(args) === JSON.stringify({ query: { includeInactive: "yes" } }))).toHaveLength(2);
  });

  test("a variation label the product already has shows the server message and keeps the form", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_variation/ });
    supa.rpc("create_variation", "products/create-variation-duplicate");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, WATER_500)).toBeVisible();
    await runRowAction(rowOf(page, WATER_500), "add-variation");
    await page.getByTestId("product-variation-label").fill("1L");
    await page.getByTestId("product-variation-save").click();

    await expect(page.getByTestId("product-variation-error")).toHaveText("This product already has a variation with that label.");
    await expect(page.getByTestId("product-variation-label")).toHaveValue("1L");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });
});

test.describe("Owner wholesale prices", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_products", "products/list");
    supa.rpc("list_price_tiers", "pricing/tiers");
  });

  test("lists the tiers of a product with who gets them, the minimum and the price", async ({ page, supa }) => {
    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "wholesale-prices");

    const tiers = await capturedFixture(supa, "list_price_tiers", "pricing/tiers");

    await expect(page.getByTestId("product-tier-everyone-10")).toHaveText("Everyone · 10+ units");
    await expect(page.getByTestId("product-tier-wholesale-1")).toHaveText("Wholesale · 1+ units");
    await expect(page.getByTestId("cell-everyone-10-amount")).toHaveText("₱32.00");
    await expect(page.getByTestId("cell-wholesale-1-amount")).toHaveText("₱30.00");
    await expect(page.getByTestId("data-table-row-everyone-10")).toBeVisible();
    expect(tiers).toHaveLength(2);
    expect(supa.calls("list_price_tiers")).toEqual([{ product_id: ROUND_REFILL }]);
  });

  test("shows the empty state when the product has no tiers", async ({ page, supa }) => {
    supa.rpc("list_price_tiers", { fixture: "pricing/tiers", transform: () => [] });

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "wholesale-prices");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No wholesale prices yet");
  });

  test("adding a tier follows the minimum quantity rule of its audience, sends it and reloads the list", async ({ page, supa }) => {
    supa.rpc("set_price_tier", "pricing/set-tier");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "wholesale-prices");
    await expect(page.getByTestId("product-tier-wholesale-1")).toBeVisible();

    await expect(page.getByTestId("product-tier-block-reason")).toHaveText("Enter a minimum quantity of 2 or more.");
    await expect(page.getByTestId("product-tier-save")).toBeDisabled();

    await page.getByTestId("product-tier-min-qty").fill("1");
    await expect(page.getByTestId("product-tier-block-reason")).toHaveText("Enter a minimum quantity of 2 or more.");

    await page.getByTestId("product-tier-audience").click();
    await page.getByTestId("select-option-wholesale").click();

    await expect(page.getByTestId("product-tier-block-reason")).toHaveText("Enter a price.");

    await page.getByTestId("product-tier-min-qty").fill("5");
    await page.getByTestId("product-tier-amount").fill("28");
    await expect(page.getByTestId("product-tier-block-reason")).toHaveCount(0);

    supa.rpc("list_price_tiers", {
      fixture: "pricing/tiers",
      transform: (body) => [...body, { ...body[0], id: "00000000-0000-4000-8000-00e2e0000201", customerType: "wholesale", minQty: 5, amount: 2800 }],
    });

    await page.getByTestId("product-tier-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Wholesale price saved");
    await expect(page.getByTestId("product-tier-wholesale-5")).toHaveText("Wholesale · 5+ units");
    await expect(page.getByTestId("cell-wholesale-5-amount")).toHaveText("₱28.00");
    await expect(page.getByTestId("product-tier-min-qty")).toHaveValue("");
    await expect(page.getByTestId("product-tier-amount")).toHaveValue("");
    expect(supa.calls("set_price_tier")).toEqual([{ product_id: ROUND_REFILL, body: { customerType: "wholesale", minQty: 5, amount: 2800 } }]);
    expect(supa.calls("list_price_tiers")).toHaveLength(2);
  });

  test("removing a tier sends its audience and minimum and reloads the list", async ({ page, supa }) => {
    supa.rpc("remove_price_tier", "pricing/remove-tier");

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "wholesale-prices");
    await expect(page.getByTestId("product-tier-wholesale-1")).toBeVisible();

    supa.rpc("list_price_tiers", { fixture: "pricing/tiers", transform: (body) => body.filter(({ customerType }) => customerType == null) });

    await runRowAction(page.getByTestId("data-table-row-wholesale-1"), "remove");

    await expect(page.getByTestId("toast-message")).toHaveText("Wholesale price removed");
    await expect(page.getByTestId("product-tier-wholesale-1")).toHaveCount(0);
    await expect(page.getByTestId("product-tier-everyone-10")).toBeVisible();
    expect(supa.calls("remove_price_tier")).toEqual([{ product_id: ROUND_REFILL, body: { customerType: "wholesale", minQty: 1 } }]);
  });

  test("removing a tier someone else already removed shows the server message and keeps the list", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/remove_price_tier/ });
    supa.rpc("remove_price_tier", "pricing/remove-tier-not-found");

    supa.rpc("list_price_tiers", {
      fixture: "pricing/tiers",
      transform: (body) => [...body, { ...body[0], id: "00000000-0000-4000-8000-00e2e0000202", customerType: "wholesale", minQty: 7, amount: 2900 }],
    });

    await page.goto("/owner/inventory");
    await expect(rowOf(page, ROUND_REFILL)).toBeVisible();
    await runRowAction(rowOf(page, ROUND_REFILL), "wholesale-prices");
    await runRowAction(page.getByTestId("data-table-row-wholesale-7"), "remove");

    await expect(page.getByTestId("toast-message")).toHaveText("Price tier not found.");
    await expect(page.getByTestId("product-tier-wholesale-7")).toBeVisible();
    expect(supa.calls("list_price_tiers")).toHaveLength(1);
  });
});
