import { expect, test, type TSupabaseMock } from "../support/test.ts";

const RETURNED_TRIP = "cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const RECONCILE_URL = `/cashier/trips/${RETURNED_TRIP}/reconcile`;

function mockReconcile(supa: TSupabaseMock) {
  supa.rpc("get_trip", "trips/detail-returned-cashier");
}

test.describe("Reconcile trip", () => {
  test.use({ user: "cashier" });

  test("shows the counts, the cash and the deliveries of a returned trip", async ({ page, supa }) => {
    mockReconcile(supa);

    await page.goto(RECONCILE_URL);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Loaded 11 Dec 2026, 5:27 AM");
    await expect(page.getByTestId("trip-reconcile-status")).toHaveText("Returned");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-productName`)).toHaveText("Round Container Refill");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-full`)).toHaveText("Matches");
    await expect(page.getByTestId(`cell-${ROUND_REFILL}-empty`)).toHaveText("Matches");
    await expect(page.getByTestId("trip-reconcile-expected-cash")).toHaveText("₱105.00");
    await expect(page.getByTestId("trip-reconcile-cash-variance")).toHaveText("Matches");
    await expect(page.getByTestId("trip-reconcile-deliveries")).toContainText("Nenita Ocampo");
    await expect(page.getByTestId("trip-reconcile-deliveries")).toContainText("1 x Round Container Refill");
    await expect(page.getByTestId("trip-reconcile-deliveries")).toContainText("₱35.00");
    await expect(page.getByTestId("trip-reconcile-record-shortage")).toHaveCount(0);
  });

  test("reconciles the trip and goes back to the trips", async ({ page, supa }) => {
    mockReconcile(supa);
    supa.rpc("reconcile_trip", "trips/reconcile-cashier");
    supa.rpc("list_trips", "trips/list-cashier");
    supa.rpc("list_employee_options", "employees/riders-cashier");

    await page.goto(RECONCILE_URL);
    await expect(page.getByTestId("trip-reconcile-status")).toHaveText("Returned");
    await page.getByTestId("trip-reconcile-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page).toHaveURL(/\/cashier\/trips$/);
    await expect(page.getByTestId("trips-table")).toBeVisible();
    expect(supa.calls("reconcile_trip")).toEqual([{ id: RETURNED_TRIP }]);
  });

  test("shows the variances and offers to record a shortage", async ({ page, supa }) => {
    supa.rpc("get_trip", {
      fixture: "trips/detail-returned-cashier",
      transform: (trip) => ({
        ...trip,
        hasShortage: false,
        cashVariance: -500,
        lines: trip.lines.map((line) => ({ ...line, varianceFull: -1, returnedFull: (line.returnedFull ?? 0) - 1 })),
      }),
    });

    await page.goto(RECONCILE_URL);

    await expect(page.getByTestId(`cell-${ROUND_REFILL}-full`)).toHaveText("-1 off");
    await expect(page.getByTestId("trip-reconcile-cash-variance")).toHaveText("Short ₱5.00");
    await expect(page.getByTestId("trip-reconcile-record-shortage")).toBeVisible();
  });

  test("is view only once the trip is reconciled", async ({ page, supa }) => {
    supa.rpc("get_trip", { fixture: "trips/detail-returned-cashier", transform: (trip) => ({ ...trip, status: "reconciled", reconciledAt: trip.returnedAt }) });

    await page.goto(RECONCILE_URL);

    await expect(page.getByTestId("trip-reconcile-status")).toHaveText("Reconciled");
    await expect(page.getByTestId("trip-reconcile-submit")).toHaveCount(0);
  });

  test("shows an empty deliveries table", async ({ page, supa }) => {
    supa.rpc("get_trip", { fixture: "trips/detail-returned-cashier", transform: (trip) => ({ ...trip, deliveries: [] }) });

    await page.goto(RECONCILE_URL);

    await expect(page.getByTestId("trip-reconcile-deliveries")).toContainText("No deliveries logged.");
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    supa.rpc("get_trip", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_trip/ });

    await page.goto(RECONCILE_URL);
    await expect(page.getByTestId("trip-reconcile-error")).toContainText("Something went wrong.");

    mockReconcile(supa);
    await page.getByTestId("trip-reconcile-retry").click();

    await expect(page.getByTestId("trip-reconcile-status")).toHaveText("Returned");
  });
});
