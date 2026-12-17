import { expect, test } from "../support/test.ts";
import { TRIP_ID, isRefresh, pushFixture, pushedBatches } from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

const RETURN_URL = `/rider/trip/${TRIP_ID}/return`;

test.describe("Return summary", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("shows what the rider should hand back", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(RETURN_URL);

    await expect(page.getByTestId("page-header-title")).toHaveText("Return summary");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText(`Trip ${TRIP_ID}`);
    await expect(page.getByTestId("return-expected-full")).toHaveText("Expected full3");
    await expect(page.getByTestId("return-expected-empties")).toHaveText("Expected empties5");
    await expect(page.getByTestId("return-expected-cash")).toHaveText("₱205.00");
    await expect(page.getByTestId("return-end-trip")).toBeVisible();
  });

  test("ending the trip asks first, pushes trip.end and locks the trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      when: isRefresh,
      transform: (body) => ({ ...body, trip: body.trip != null ? { ...body.trip, status: "returning", endedAt: "2026-12-10T22:40:00.000Z" } : null }),
    });

    supa.rpc("push_ops", pushFixture("sync/push-trip-end-applied"));

    await page.goto(RETURN_URL);
    await page.getByTestId("return-end-trip").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Deliveries lock once the trip is ended.");
    expect(supa.calls("push_ops")).toHaveLength(0);

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Trip ended");
    await expect(page).toHaveURL(/\/rider$/);
    await expect(page.getByTestId("trip-ended").getByTestId("empty-state-title")).toHaveText("Trip ended");
    await expect(page.getByTestId("trip-return-summary")).toBeVisible();
    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    const batches = pushedBatches(supa);

    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual([{ opId: expect.any(String), occurredAt: expect.any(String), kind: "trip.end", payload: { tripId: TRIP_ID } }]);
  });

  test("cancelling the end-trip confirmation keeps the trip open", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(RETURN_URL);
    await page.getByTestId("return-end-trip").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
    await expect(page.getByTestId("return-end-trip")).toBeVisible();
    expect(supa.calls("push_ops")).toHaveLength(0);
  });

  test("an ended trip still shows the summary but cannot be ended again", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({ ...body, trip: body.trip != null ? { ...body.trip, status: "returning" } : null }),
    });

    await page.goto(RETURN_URL);

    await expect(page.getByTestId("return-expected-cash")).toHaveText("₱205.00");
    await expect(page.getByTestId("return-end-trip")).toHaveCount(0);
  });

  test("a trip id that is not the rider's trip is not found", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(`/rider/trip/00000000-0000-4000-8000-0000000000aa/return`);

    await expect(page.getByTestId("return-empty").getByTestId("empty-state-title")).toHaveText("Trip not found");
    await expect(page.getByTestId("return-empty").getByTestId("empty-state-description")).toHaveText("This trip may not exist.");
    await expect(page.getByTestId("return-end-trip")).toHaveCount(0);
    await expect(page.getByTestId("page-header-subtitle")).toHaveCount(0);
  });

  test("the back link returns to today's trip", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto(RETURN_URL);
    await page.getByTestId("page-header-back").click();

    await expect(page).toHaveURL(/\/rider$/);
    await expect(page.getByTestId("page-header-title")).toHaveText("Today's trip");
  });
});
