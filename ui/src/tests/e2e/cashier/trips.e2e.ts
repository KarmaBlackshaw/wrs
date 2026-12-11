import type { TEmployeeOptionsQuery } from "@wrs/contract/employee";
import type { TTripListQuery } from "@wrs/contract/trip";

import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { runRowAction } from "../support/rowActions.ts";

const RETURNED_TRIP = "cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

const RETURNING_TRIP = "c5d12325-bebc-4937-8cee-f27eccc315ba";

const OPEN_TRIP = "b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8";

const RECONCILED_TRIP = "ebf38e75-db8e-4e3e-a2fb-0c62121535db";

function mockTrips(supa: TSupabaseMock) {
  supa.rpc("list_trips", "trips/list-cashier");
  supa.rpc("list_employee_options", "employees/riders-cashier");
}

test.describe("Trips", () => {
  test.use({ user: "cashier" });

  test("lists the trips with their status and cash", async ({ page, supa }) => {
    mockTrips(supa);

    await page.goto("/cashier/trips");

    await expect(page.getByTestId("panel-count")).toHaveText("95 records");
    await expect(page.getByTestId(`cell-${RETURNED_TRIP}-riderName`)).toHaveText("Corazon Villanueva");
    await expect(page.getByTestId(`cell-${RETURNED_TRIP}-status`)).toHaveText("Returned");
    await expect(page.getByTestId(`cell-${RETURNED_TRIP}-loadedAt`)).toHaveText("11 Dec 2026, 5:27 AM");
    await expect(page.getByTestId(`cell-${RETURNED_TRIP}-expectedCash`)).toHaveText("₱105.00");
    await expect(page.getByTestId(`cell-${RETURNED_TRIP}-remitted`)).toHaveText("₱105.00");
    await expect(page.getByTestId(`cell-${RETURNING_TRIP}-status`)).toHaveText("Returning");
    await expect(page.getByTestId(`cell-${RETURNING_TRIP}-remitted`)).toHaveText("-");
    await expect(page.getByTestId(`cell-${OPEN_TRIP}-status`)).toHaveText("Open");
    await expect(page.getByTestId(`cell-${RECONCILED_TRIP}-status`)).toHaveText("Reconciled");
  });

  test("offers the action that fits each trip's status", async ({ page, supa }) => {
    mockTrips(supa);
    supa.rpc("get_trip", "trips/detail-returning-cashier");

    await page.goto("/cashier/trips");

    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`).getByTestId("row-actions-item-reconcile")).toBeAttached();
    await expect(page.getByTestId(`data-table-row-${OPEN_TRIP}`).getByTestId("row-actions-item-view")).toBeAttached();
    await expect(page.getByTestId(`data-table-row-${RECONCILED_TRIP}`).getByTestId("row-actions-item-view")).toBeAttached();
    await runRowAction(page.getByTestId(`data-table-row-${RETURNING_TRIP}`), "receive");

    await expect(page).toHaveURL(new RegExp(`/cashier/trips/${RETURNING_TRIP}/receive$`));
    await expect(page.getByTestId("trip-receive-status")).toHaveText("Returning");
  });

  test("pages through the trips", async ({ page, supa }) => {
    mockTrips(supa);
    supa.rpc("list_trips", { fixture: "trips/list-page-2-cashier", when: ({ query }: { query: TTripListQuery }) => query.page === 2 });

    await page.goto("/cashier/trips");
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 95");
    await expect(page.getByTestId("pagination-prev")).toBeDisabled();
    await page.getByTestId("pagination-next").click();

    await expect(page.getByTestId("pagination-summary")).toHaveText("21–40 of 95");
    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`)).toHaveCount(0);
    await expect(page).toHaveURL(/page=2/);
  });

  test("filters the trips by status", async ({ page, supa }) => {
    mockTrips(supa);
    supa.rpc("list_trips", { fixture: "trips/list-returning-cashier", when: ({ query }: { query: TTripListQuery }) => query.status === "returning" });

    await page.goto("/cashier/trips");
    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`)).toBeVisible();
    await page.getByTestId("cashier-trips-filter-status").click();
    await page.getByTestId("select-option-returning").click();

    await expect(page.getByTestId(`data-table-row-${RETURNING_TRIP}`)).toBeVisible();
    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`)).toHaveCount(0);
    await expect(page).toHaveURL(/status=returning/);
  });

  test("says so when no trip matches", async ({ page, supa }) => {
    mockTrips(supa);
    supa.rpc("list_trips", { fixture: "trips/list-cashier", transform: (trips) => ({ ...trips, items: [], total: 0 }) });

    await page.goto("/cashier/trips");

    await expect(page.getByTestId("trips-empty")).toContainText("Start a new load-out to send a rider out.");
    await expect(page.getByTestId("panel-count")).toHaveText("0 records");
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockTrips(supa);
    supa.rpc("list_trips", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_trips/ });

    await page.goto("/cashier/trips");
    await expect(page.getByTestId("trips-table")).toContainText("Something went wrong.");

    supa.rpc("list_trips", "trips/list-cashier");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`)).toBeVisible();
  });

  test("opens the new load-out form", async ({ page, supa }) => {
    mockTrips(supa);

    supa.rpc("list_employee_options", {
      fixture: "employees/riders-available-cashier",
      when: ({ query }: { query: TEmployeeOptionsQuery }) => query.scope === "available_for_trip",
    });

    supa.rpc("list_products", "products/list-cashier");
    supa.rpc("list_container_types", "container-types/list-cashier");
    supa.rpc("list_holdings", "holdings/station-cashier");

    await page.goto("/cashier/trips");
    await expect(page.getByTestId(`data-table-row-${RETURNED_TRIP}`)).toBeVisible();
    await page.getByTestId("cashier-trips-new").click();

    await expect(page).toHaveURL(/\/cashier\/trips\/new$/);
    await expect(page.getByTestId("page-header-title")).toHaveText("New load-out");
  });
});
