import { expect, test } from "../support/test.ts";
import { AQUINO_ID, HERNANDEZ_ID, MAGSINO_ID, MANALO_ID, MERCADO_ID, NAVARRO_ID, TRIP_ID, VILLARUEL_ID } from "./support.ts";

const SNAPSHOT = "sync/snapshot-rider1";

test.describe("Today's trip", () => {
  test.use({ user: "rider1" });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("shows the open trip with its totals and the rider's customers", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider");

    await expect(page.getByTestId("page-header-title")).toHaveText("Today's trip");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText(`Trip ${TRIP_ID}`);
    await expect(page.getByTestId("trip-loaded")).toHaveText("Loaded8");
    await expect(page.getByTestId("trip-delivered")).toHaveText("Delivered5");
    await expect(page.getByTestId("trip-left")).toHaveText("Left3");
    await expect(page.getByTestId("trip-end")).toBeVisible();
    await expect(page.getByTestId("panel-count")).toHaveText("6 records");

    for (const [id, name] of [
      [NAVARRO_ID, "Teresita Navarro"],
      [MAGSINO_ID, "Perlita Magsino"],
      [MANALO_ID, "Estrella Manalo"],
      [HERNANDEZ_ID, "Aling Rosa Hernandez"],
      [MERCADO_ID, "Eduardo Mercado"],
      [VILLARUEL_ID, "Mang Tomas Villaruel"],
    ]) {
      await expect(page.getByTestId(`cell-${id}-name`)).toHaveText(name);
    }

    await expect(page.getByTestId(`data-table-row-${AQUINO_ID}`)).toHaveCount(0);
  });

  test("marks delivered customers and offers Deliver on the rest", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider");

    await expect(page.getByTestId(`cell-${NAVARRO_ID}-status`)).toHaveText(/^Due\s*Deliver$/);
    await expect(page.getByTestId(`cell-${MERCADO_ID}-status`)).toHaveText(/^Due\s*Deliver$/);
    await expect(page.getByTestId(`cell-${HERNANDEZ_ID}-status`)).toHaveText(/^Due\s*Delivered$/);
    await expect(page.getByTestId(`cell-${MAGSINO_ID}-status`)).toHaveText(/^Due\s*Delivered$/);
  });

  test("an undelivered customer opens the delivery form, a delivered one does not", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider");
    await page.getByTestId(`row-open-${HERNANDEZ_ID}`).click();

    await expect(page).toHaveURL(/\/rider$/);

    await page.getByTestId(`row-open-${NAVARRO_ID}`).click();

    await expect(page).toHaveURL(new RegExp(`/rider/trip/${TRIP_ID}/deliver/${NAVARRO_ID}$`));
    await expect(page.getByTestId("deliver-customer-name")).toHaveText("Teresita Navarro");
  });

  test("End trip opens the return summary", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", SNAPSHOT);

    await page.goto("/rider");
    await page.getByTestId("trip-end").click();

    await expect(page).toHaveURL(new RegExp(`/rider/trip/${TRIP_ID}/return$`));
    await expect(page.getByTestId("page-header-title")).toHaveText("Return summary");
  });

  test("a customer past their due date is Overdue", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({
        ...body,
        customers: body.customers.map((customer) => (customer.id === NAVARRO_ID ? { ...customer, nextDueOn: "2026-12-01" } : customer)),
      }),
    });

    await page.goto("/rider");

    await expect(page.getByTestId(`cell-${NAVARRO_ID}-status`)).toHaveText(/^Overdue\s*Deliver$/);
  });

  test("no open trip shows the empty state and no End trip button", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", { fixture: SNAPSHOT, transform: (body) => ({ ...body, trip: null }) });

    await page.goto("/rider");

    await expect(page.getByTestId("trip-empty").getByTestId("empty-state-title")).toHaveText("No open trip");
    await expect(page.getByTestId("trip-empty").getByTestId("empty-state-description")).toHaveText("Ask your cashier to load out a trip to get started.");
    await expect(page.getByTestId("trip-end")).toHaveCount(0);
    await expect(page.getByTestId("page-header-subtitle")).toHaveCount(0);
  });

  test("an ended trip is locked and links to the return summary", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", {
      fixture: SNAPSHOT,
      transform: (body) => ({ ...body, trip: body.trip != null ? { ...body.trip, status: "returning" } : null }),
    });

    await page.goto("/rider");

    await expect(page.getByTestId("trip-ended").getByTestId("empty-state-title")).toHaveText("Trip ended");
    await expect(page.getByTestId("trip-return-summary")).toBeVisible();
    await expect(page.getByTestId("trip-end")).toHaveCount(0);
    await expect(page.getByTestId(`row-open-${NAVARRO_ID}`)).toHaveCount(0);
    await expect(page.getByTestId(`cell-${NAVARRO_ID}-status`)).toHaveText("Due");
  });

  test("a rider with no customers sees the empty table", async ({ page, supa }) => {
    supa.rpc("pull_snapshot", { fixture: SNAPSHOT, transform: (body) => ({ ...body, customers: [] }) });

    await page.goto("/rider");

    await expect(page.getByTestId("trip-customers-empty").getByTestId("empty-state-title")).toHaveText("No customers");
    await expect(page.getByTestId("panel-count")).toHaveText("0 records");
  });
});
