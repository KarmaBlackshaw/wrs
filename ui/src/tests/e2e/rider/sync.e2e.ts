import type { BrowserContext, Page } from "@playwright/test";

import { expect, test } from "../support/test.ts";
import { NAVARRO_ID, ROUND_REFILL_ID, TRIP_ID, pushFixture, pushedBatches } from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

// The dev server loads each route on first visit, which fails offline, so the return and delivery routes are visited before the network drops.
async function openDeliveryFormOffline({ page, context }: { page: Page; context: BrowserContext }) {
  await page.goto("/rider");
  await page.getByTestId("trip-end").click();
  await expect(page.getByTestId("return-end-trip")).toBeVisible();
  await page.getByTestId("page-header-back").click();
  await page.getByTestId(`row-open-${NAVARRO_ID}`).click();
  await expect(page.getByTestId("deliver-confirm")).toBeVisible();

  await context.setOffline(true);

  await expect(page.getByTestId("sync-status")).toHaveText("Offline");
}

async function recordDelivery(page: Page) {
  await page.getByTestId(`deliver-qty-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
  await page.getByTestId(`deliver-empties-${ROUND_REFILL_ID}`).getByTestId("stepper-increment").click();
  await page.getByTestId("deliver-confirm").click();
  await page.getByTestId("confirm-dialog-confirm").click();
}

test.describe("Offline sync", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt, supa }) => {
    await page.clock.setFixedTime(capturedAt);
    supa.rpc("pull_snapshot", SNAPSHOT);
  });

  test("a delivery recorded offline waits as pending and is pushed once the device is back online", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    await openDeliveryFormOffline({ page, context });
    await recordDelivery(page);

    await expect(page.getByTestId("toast-message")).toHaveText("Delivery saved");
    await expect(page).toHaveURL(/\/rider$/);
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");
    await expect(page.getByTestId("trip-delivered")).toHaveText("Delivered6");
    await expect(page.getByTestId("trip-left")).toHaveText("Left2");
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-status`)).toHaveText(/^Due\s*Delivered$/);
    expect(supa.calls("push_ops")).toHaveLength(0);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveText("Delivery · Teresita Navarro · ₱35.00");
    await expect(page.getByTestId("sync-op-detail")).toHaveText("Waiting");

    await page.keyboard.press("Escape");
    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);

    expect(batches[0]).toEqual([
      expect.objectContaining({
        kind: "delivery.create",
        payload: expect.objectContaining({
          tripId: TRIP_ID,
          customerId: NAVARRO_ID,
          lines: [{ productId: ROUND_REFILL_ID, qty: 1, emptiesCollected: 1, unitPrice: 3500 }],
          paymentType: "cash",
        }),
      }),
    ]);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveCount(0);
    await expect(page.getByTestId("sync-conflict-label")).toHaveCount(0);
  });

  test("a push result with a conflict is reported as sent to the owner and can be dismissed", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-delivery-duplicate"));

    await openDeliveryFormOffline({ page, context });
    await recordDelivery(page);

    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("1 sent to owner");
    expect(supa.calls("push_ops")).toHaveLength(1);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveCount(0);
    await expect(page.getByTestId("sync-conflict-label")).toHaveText("Delivery · Teresita Navarro · ₱35.00");
    await expect(page.getByTestId("sync-conflict-detail")).toHaveText("Sent to owner for review: Second delivery to this customer");

    await page.getByTestId("sync-conflict-dismiss").click();

    await expect(page.getByTestId("sync-conflict-label")).toHaveCount(0);

    await page.keyboard.press("Escape");

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");
  });

  test("ending the trip while items are pending warns, and both ops are pushed in order when back online", async ({ page, context, supa }) => {
    supa.rpc("push_ops", pushFixture("sync/push-delivery-applied"));

    await openDeliveryFormOffline({ page, context });
    await recordDelivery(page);
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 1 pending");

    await page.getByTestId("trip-end").click();
    await page.getByTestId("return-end-trip").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(
      "1 item is still pending and will sync when you're back online.\nEnd the trip anyway? Deliveries lock once it's ended."
    );

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message").filter({ hasText: "Trip ended" })).toBeVisible();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 2 pending");
    await expect(page.getByTestId("trip-ended").getByTestId("empty-state-title")).toHaveText("Trip ended");
    expect(supa.calls("push_ops")).toHaveLength(0);

    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);
    expect(batches[0]?.map(({ kind }) => kind)).toEqual(["delivery.create", "trip.end"]);
  });

  test("a push the server rejects as invalid marks the item failed and asks for an update", async ({ page, supa, qaGuard }) => {
    supa.rpc("push_ops", "sync/push-rejected");
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/push_ops/ });
    qaGuard.expect({ kind: "console", text: /Some fields are invalid/ });

    await page.goto("/rider");
    await page.getByTestId(`row-open-${NAVARRO_ID}`).click();
    await recordDelivery(page);

    await expect(page.getByTestId("sync-status")).toHaveText("1 failed — update the app");

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveText("Delivery · Teresita Navarro · ₱35.00");
    await expect(page.getByTestId("sync-op-detail")).toHaveText("Update the app");
    expect(supa.calls("push_ops")).toHaveLength(1);
  });
});
