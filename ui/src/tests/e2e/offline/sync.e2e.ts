import type { BrowserContext, Page } from "@playwright/test";

import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { hasQuery } from "../support/query.ts";
import { pushFixture, pushedBatches } from "../rider/support.ts";
import { CONNECTION_ERROR, QUEUED_TOAST, seedOfflineFunctions } from "./support.ts";

const SUPPLIERS = "/owner/inventory/suppliers";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const ROGELIO = "00000000-0000-4000-8000-000300000014";

const DUPLICATE_MESSAGE = "A supplier with this name already exists.";

async function addSupplier(page: Page, name: string) {
  await page.getByTestId("suppliers-add").click();
  await page.getByTestId("supplier-form-name").fill(name);
  await page.getByTestId("supplier-form-submit").click();
}

async function holdPushOps(page: Page) {
  let release = () => {};

  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route("**/rest/v1/rpc/push_ops", async (route) => {
    await gate;
    await route.fallback();
  });

  return release;
}

function supplierCall(name: string) {
  return expect.objectContaining({
    kind: "rpc.call",
    payload: {
      fn: "create_supplier",
      args: { body: { name, contactName: null, phone: null, email: null, terms: null, active: true } },
      workspace: "owner",
    },
  });
}

test.describe("Offline changes on the back office", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
  });

  test("a supplier added offline waits as pending, then syncs through push_ops and reloads the list", async ({ page, context, supa, qaShot }) => {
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
    await qaShot("owner-supplier-pending");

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

  test("a view never seen online shows the connection error offline", async ({ page, context, supa }) => {
    supa.rpc("list_suppliers", { fixture: "suppliers/list-all", when: hasQuery({ includeInactive: "yes" }) });

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const callsOnline = supa.calls("list_suppliers").length;

    await context.setOffline(true);
    await page.getByTestId("filter-chip-show").click();
    await page.getByTestId("filter-panel-show").getByTestId("segmented-control-all").click();

    await expect(page.getByTestId("empty-state-title")).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description")).toHaveText(CONNECTION_ERROR);
    await expect(page.getByTestId("panel-count")).toHaveCount(0);
    await expect(page.getByTestId("data-table-table")).toHaveCount(0);
    expect(supa.calls("list_suppliers")).toHaveLength(callsOnline);
  });

  test("a write with no saved function list fails instead of queuing", async ({ page, context, supa, qaGuard }) => {
    supa.rpc("get_offline_functions", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_offline_functions/ });
    qaGuard.expect({ kind: "console", text: /Something went wrong/ });
    qaGuard.expect({ kind: "requestfailed", url: /\/rpc\/create_supplier/ });

    await page.route("**/rest/v1/rpc/create_supplier", (route) => route.abort("internetdisconnected"));

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();

    await context.setOffline(true);
    await addSupplier(page, "[TEST] e2e unsaved supplier");

    await expect(page.getByTestId("toast-message")).toHaveText(CONNECTION_ERROR);
    await expect(page.getByTestId("supplier-form-submit")).toBeVisible();
    await expect(page.getByTestId("supplier-form-name")).toHaveValue("[TEST] e2e unsaved supplier");
    await expect(page.getByTestId("sync-status")).toHaveText("Offline");
    expect(supa.calls("push_ops")).toHaveLength(0);

    await page.keyboard.press("Escape");
    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("All caught up");
  });

  test("a change made while an earlier one waits is queued behind it", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();

    await context.setOffline(true);
    await addSupplier(page, "[TEST] e2e first supplier");
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    const releasePush = await holdPushOps(page);

    await context.setOffline(false);
    await expect(page.getByTestId("sync-status")).toHaveText("Syncing…");

    await addSupplier(page, "[TEST] e2e second supplier");

    await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
    expect(supa.calls("create_supplier")).toHaveLength(0);

    await page.getByTestId("sync-status").click();
    await expect(page.getByTestId("sync-op-label")).toHaveCount(2);
    await page.keyboard.press("Escape");

    releasePush();

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");
    expect(pushedBatches(supa)).toEqual([[supplierCall("[TEST] e2e first supplier")], [supplierCall("[TEST] e2e second supplier")]]);
    expect(supa.calls("create_supplier")).toHaveLength(0);
  });

  test("a second tap on Retry sends the change once", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-duplicate"));

    await page.goto(SUPPLIERS);
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await context.setOffline(true);
    await addSupplier(page, "AquaPack Trading");
    await context.setOffline(false);
    await expect(page.getByTestId("sync-status")).toHaveText("1 not saved");

    await page.getByTestId("sync-status").click();
    await page.getByTestId("sync-rejected-retry").dblclick();

    await expect.poll(() => pushedBatches(supa).length).toBe(2);
    await expect(page.getByTestId("sync-status")).toHaveText("1 not saved");
    await expect(page.getByTestId("sync-rejected")).toHaveCount(1);

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(2);
    expect(batches[1]).toEqual([supplierCall("AquaPack Trading")]);
  });
});

function mockSell(supa: TSupabaseMock) {
  supa.rpc("get_current_drawer", "drawer/current-cashier");
  supa.rpc("list_products", "products/list-cashier");
  supa.rpc("list_customers", "customers/list-cashier");
}

async function openSellOffline({ page, context }: { page: Page; context: BrowserContext }) {
  await page.goto("/cashier/sell");
  await expect(page.getByTestId("sell-price-" + ROUND_REFILL)).toHaveText("₱35.00");

  await context.setOffline(true);

  await expect(page.getByTestId("sync-status")).toHaveText("Offline");
}

test.describe("Offline walk-in sale", () => {
  test.use({ user: "cashier" });

  test("a sale made offline is priced when it syncs and is sent through push_ops", async ({ page, context, supa, qaShot }) => {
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
    await qaShot("cashier-sell-offline");

    await page.getByTestId("sell-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("1× Round Container Refill Prices are set when the sale syncs.");
    await qaShot("cashier-sell-confirm");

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
            workspace: "cashier",
            args: { body: expect.objectContaining({ paymentType: "cash", lines: [expect.objectContaining({ productId: ROUND_REFILL, qty: 1 })] }) },
          }),
        }),
      ],
    ]);

    expect(supa.calls("create_walk_in_sale")).toHaveLength(0);
  });

  test("lending offline says to connect and keeps Confirm disabled", async ({ page, context, supa }) => {
    mockSell(supa);
    await seedOfflineFunctions(page, supa);

    await openSellOffline({ page, context });
    await page.getByTestId("sell-select-customer").click();
    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await expect(page.getByTestId("sell-customer")).toContainText("Rogelio Pascual");

    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await page.getByTestId(`sell-borrowed-${ROUND_REFILL}`).getByTestId("stepper-increment").click();

    await expect(page.getByTestId("sell-alert")).toHaveText("Connect to lend containers. The deposit is worked out online.");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
    await expect(page.getByTestId("sell-total-on-sync")).toHaveCount(0);
    expect(supa.calls("quote_walk_in_sale")).toHaveLength(0);
  });

  test("an empty cart offline shows a zero total and no Confirm", async ({ page, context, supa }) => {
    mockSell(supa);

    await openSellOffline({ page, context });

    await expect(page.getByTestId("sell-total")).toHaveText("₱0.00");
    await expect(page.getByTestId("sell-confirm")).toBeDisabled();
    await expect(page.getByTestId("sell-alert")).toHaveCount(0);
    await expect(page.getByTestId("sell-total-on-sync")).toHaveCount(0);
  });

  test("cancelling the offline confirmation sends nothing and keeps the cart", async ({ page, context, supa }) => {
    mockSell(supa);

    await openSellOffline({ page, context });
    await page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await page.getByTestId("sell-confirm").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeVisible();

    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
    await expect(page.getByTestId(`sell-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("1");
    await expect(page.getByTestId("sell-total-on-sync")).toHaveText("Priced when it syncs");
    expect(supa.calls("push_ops")).toHaveLength(0);
  });
});

test.describe("Offline container return", () => {
  test.use({ user: "cashier" });

  test.beforeEach(({ supa }) => {
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_customers", "customers/list-cashier");
  });

  async function pickHolderOffline({ page, context }: { page: Page; context: BrowserContext }) {
    await page.goto("/cashier/return-container");
    await expect(page.getByTestId(`customer-picker-result-${ROGELIO}`)).toBeVisible();

    await context.setOffline(true);

    await expect(page.getByTestId("sync-status")).toHaveText("Offline");

    await page.getByTestId(`customer-picker-result-${ROGELIO}`).click();
    await page.getByTestId("return-qty-round").getByTestId("stepper-increment").click();
  }

  test("the refund is worked out on sync", async ({ page, context, supa, qaShot }) => {
    await pickHolderOffline({ page, context });

    await expect(page.getByTestId("return-customer")).toContainText("Rogelio Pascual");
    await expect(page.getByTestId("return-refund-on-sync")).toHaveText("Worked out when it syncs");
    await expect(page.getByTestId("return-refund")).toHaveCount(0);
    await expect(page.getByTestId("return-submit")).toBeEnabled();
    expect(supa.calls("quote_container_return")).toHaveLength(0);
    await qaShot("cashier-return-offline");
  });

  test("confirming offline queues the return without a toast", async ({ page, context, supa }) => {
    await pickHolderOffline({ page, context });
    await page.getByTestId("return-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
    await expect(page.getByTestId("return-no-customer")).toBeVisible();
    await expect(page.getByTestId("customer-picker")).toBeVisible();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");
    expect(supa.calls("commit_container_return")).toHaveLength(0);
  });

  test("the queued return is sent through push_ops when back online", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));

    await pickHolderOffline({ page, context });
    await page.getByTestId("return-submit").click();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    expect(pushedBatches(supa)).toEqual([
      [
        expect.objectContaining({
          kind: "rpc.call",
          payload: {
            fn: "commit_container_return",
            args: { body: { customerId: ROGELIO, lines: [{ containerType: "round", qty: 1 }] } },
            workspace: "cashier",
          },
        }),
      ],
    ]);

    expect(supa.calls("commit_container_return")).toHaveLength(0);
  });
});
