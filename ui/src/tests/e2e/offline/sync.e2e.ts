import type { Page } from "@playwright/test";

import { expect, test } from "../support/test.ts";
import { hasQuery } from "../support/query.ts";
import { pushFixture, pushedBatches } from "../rider/support.ts";

const SUPPLIERS = "/owner/inventory/suppliers";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const QUEUED_TOAST = "Saved offline. It will sync when you're back online.";

const DUPLICATE_MESSAGE = "A supplier with this name already exists.";

async function addSupplier(page: Page, name: string) {
  await page.getByTestId("suppliers-add").click();
  await page.getByTestId("supplier-form-name").fill(name);
  await page.getByTestId("supplier-form-submit").click();
}

function supplierCall(name: string) {
  return expect.objectContaining({
    kind: "rpc.call",
    payload: {
      fn: "create_supplier",
      args: { body: { name, contactName: null, phone: null, email: null, terms: null, active: true } },
      role: "owner",
    },
  });
}

test.describe("Offline changes on the back office", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
  });

  test("a supplier added offline waits as pending, then syncs through push_ops and reloads the list", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    await context.setOffline(true);

    await expect(page.getByTestId("sync-status")).toHaveText("Offline");
    await expect(page.getByTestId("offline-banner")).toHaveText("You're offline. You see saved data, and changes sync when you reconnect.");

    await addSupplier(page, "[TEST] e2e offline supplier");

    await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
    await expect(page.getByTestId("supplier-form-submit")).toBeHidden();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");
    expect(supa.calls("create_supplier")).toHaveLength(0);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveText("Create supplier");
    await expect(page.getByTestId("sync-op-detail")).toHaveText("Waiting");
    await expect(page.getByTestId("sync-op-discard")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");
    await expect(page.getByTestId("offline-banner")).toHaveCount(0);
    expect(pushedBatches(supa)).toEqual([[supplierCall("[TEST] e2e offline supplier")]]);
    await expect.poll(() => supa.calls("list_suppliers").length).toBeGreaterThan(1);
    expect(supa.calls("create_supplier")).toHaveLength(0);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("All caught up");
  });

  test("a change the server rejects shows as not saved; Retry sends it again and Discard drops it", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-duplicate"));

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await context.setOffline(true);
    await addSupplier(page, "AquaPack Trading");
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("1 not saved");

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-rejected-label")).toHaveText("Create supplier");
    await expect(page.getByTestId("sync-rejected-detail")).toHaveText(`Not saved: ${DUPLICATE_MESSAGE}`);

    await page.getByTestId("sync-rejected-retry").click();

    await expect.poll(() => pushedBatches(supa).length).toBe(2);
    await expect(page.getByTestId("sync-status")).toHaveText("1 not saved");
    await expect(page.getByTestId("sync-rejected")).toHaveCount(1);

    const [first, second] = pushedBatches(supa);

    expect(second).toEqual([supplierCall("AquaPack Trading")]);
    expect(second?.[0]?.opId).not.toBe(first?.[0]?.opId);

    await page.getByTestId("sync-rejected-discard").click();

    await expect(page.getByTestId("sync-rejected")).toHaveCount(0);
    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("All caught up");
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");
    expect(pushedBatches(supa)).toHaveLength(2);
  });

  test("a list seen online is shown from the saved copy offline", async ({ page, context, supa }) => {
    supa.rpc("list_suppliers", { fixture: "suppliers/list-all", when: hasQuery({ includeInactive: "yes" }) });

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("filter-chip-show").click();
    await page.getByTestId("filter-panel-show").getByTestId("segmented-control-all").click();
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("filter-chip-clear-show").click();
    await expect(page.getByTestId("panel-count")).not.toHaveText("3 records");

    const callsOnline = supa.calls("list_suppliers").length;

    await context.setOffline(true);
    await page.getByTestId("filter-panel-show").getByTestId("segmented-control-all").click();

    const inactive = supa.fixture("list_suppliers", "suppliers/list-all").items.find(({ active }) => !active);

    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await expect(page.getByTestId(`cell-${inactive?.id}-status`)).toHaveText("Inactive");
    expect(supa.calls("list_suppliers")).toHaveLength(callsOnline);
  });
});

test.describe("Offline walk-in sale", () => {
  test.use({ user: "cashier" });

  test("a sale made offline is priced when it syncs and is sent through push_ops", async ({ page, context, supa }) => {
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_products", "products/list-cashier");
    supa.rpc("list_customers", "customers/list-cashier");
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));

    await page.goto("/cashier/sell");
    await expect(page.getByTestId("sell-price-" + ROUND_REFILL)).toHaveText("₱35.00");

    await context.setOffline(true);
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("sell-total-on-sync")).toHaveText("Priced when it syncs");
    await expect(page.getByTestId("sell-confirm")).toBeEnabled();
    expect(supa.calls("quote_walk_in_sale")).toHaveLength(0);

    await page.getByTestId("sell-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("1× Round Container Refill Prices are set when the sale syncs.");

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("0");
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    expect(pushedBatches(supa)).toEqual([
      [
        expect.objectContaining({
          kind: "rpc.call",
          payload: expect.objectContaining({
            fn: "create_walk_in_sale",
            role: "cashier",
            args: { body: expect.objectContaining({ paymentType: "cash", lines: [expect.objectContaining({ productId: ROUND_REFILL, qty: 1 })] }) },
          }),
        }),
      ],
    ]);

    expect(supa.calls("create_walk_in_sale")).toHaveLength(0);
  });
});
