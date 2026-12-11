import type { TConsumable } from "@wrs/contract/consumable";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

test.describe("Owner products and prices", () => {
  test("lists the products with their current price", async ({ page, supa }) => {
    supa.rpc("list_products", "products/list");

    await page.goto("/owner/inventory");
    await expect(page.getByTestId("panel-title")).toHaveText("Inventory");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const products = supa.fixture("list_products", "products/list");
    const priced = products.find(({ currentPrice }) => currentPrice != null);

    expect(priced).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${products.length} ${products.length === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${priced?.id}-name`)).toHaveText(priced?.name ?? "");
    await expect(page.getByTestId(`cell-${priced?.id}-price`)).toContainText(formatMoney(priced?.currentPrice ?? 0));
    expect(supa.calls("list_products")).toEqual([{ query: { includeInactive: "yes" } }]);
  });

  test("shows the empty state when there are no products", async ({ page, supa }) => {
    supa.rpc("list_products", { fixture: "products/list", transform: () => [] });

    await page.goto("/owner/inventory");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No products yet");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText("Add your first product to start tracking prices.");
    await expect(page.getByTestId("products-add")).toBeVisible();
  });
});

test.describe("Owner consumables", () => {
  test("lists the consumables with stock on hand", async ({ page, supa }) => {
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/inventory/consumables");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const consumables = supa.fixture("list_consumables", "consumables/list");
    const [first] = consumables;

    await expect(page.getByTestId("panel-title")).toHaveText("Inventory");
    await expect(page.getByTestId("panel-count")).toHaveText(`${consumables.length} records`);
    await expect(page.getByTestId(`data-table-row-${first?.id}`)).toContainText(first?.name ?? "");
    await expect(page.getByTestId(`cell-${first?.id}-onHand`)).toHaveText(`${first?.onHand} ${first?.unit}`);
    await expect(page.getByTestId("consumables-add")).toBeVisible();
  });

  test("the row menu offers every consumable action", async ({ page, supa }) => {
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/owner/inventory/consumables");
    const [first] = supa.fixture("list_consumables", "consumables/list");
    const row = page.getByTestId(`data-table-row-${first?.id}`);

    await expect(row).toBeVisible();
    await row.getByTestId("row-actions-trigger").click();

    for (const action of ["edit", "restock", "usage", "stock-take", "history"]) {
      await expect(row.getByTestId(`row-actions-item-${action}`)).toBeAttached();
    }
  });

  test("shows the empty state when there are no consumables", async ({ page, supa }) => {
    supa.rpc("list_consumables", { fixture: "consumables/list", transform: (): TConsumable[] => [] });

    await page.goto("/owner/inventory/consumables");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No consumables yet");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_consumables/ });
    supa.rpc("list_consumables", SERVER_ERROR);

    await page.goto("/owner/inventory/consumables");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_consumables", "consumables/list");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_consumables", "consumables/list");

    await expect(page.getByTestId(`data-table-row-${first?.id}`)).toBeVisible();
    expect(supa.calls("list_consumables")).toHaveLength(2);
  });
});

test.describe("Owner maintenance", () => {
  test("lists the maintenance items with status and usage since replacement", async ({ page, supa }) => {
    supa.rpc("list_maintenance", "maintenance/list");
    supa.rpc("list_meter_readings", "meter-readings/list");

    await page.goto("/owner/inventory/maintenance");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const items = supa.fixture("list_maintenance", "maintenance/list");
    const withLiters = items.find(({ litersSince }) => litersSince != null);

    expect(withLiters).toBeDefined();
    await expect(page.getByTestId("panel-count")).toHaveText(`${items.length} ${items.length === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${withLiters?.consumableId}-name`)).toHaveText(withLiters?.name ?? "");

    await expect(page.getByTestId(`cell-${withLiters?.consumableId}-notes`)).toContainText(
      `${withLiters?.litersSince?.toLocaleString("en-US")} L since replacement`
    );

    expect(supa.calls("list_meter_readings")).toEqual([{ query: { page: 1 } }]);
  });

  test("the row menu logs a replacement", async ({ page, supa }) => {
    supa.rpc("list_maintenance", "maintenance/list");
    supa.rpc("list_meter_readings", "meter-readings/list");

    await page.goto("/owner/inventory/maintenance");
    const [first] = supa.fixture("list_maintenance", "maintenance/list");

    await expect(page.getByTestId(`data-table-row-${first?.consumableId}`)).toBeVisible();
    await expect(page.getByTestId("row-actions-item-log-replacement").first()).toBeAttached();
  });

  test("shows the empty state when nothing is tracked", async ({ page, supa }) => {
    supa.rpc("list_maintenance", { fixture: "maintenance/list", transform: () => [] });
    supa.rpc("list_meter_readings", "meter-readings/list");

    await page.goto("/owner/inventory/maintenance");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No maintenance items yet");
  });
});
