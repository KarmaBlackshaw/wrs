import { expect, test, type TSupabaseMock } from "../support/test.ts";

const RETURNING_TRIP = "c5d12325-bebc-4937-8cee-f27eccc315ba";

const RETURNED_TRIP = "cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const RECEIVE_URL = `/cashier/trips/${RETURNING_TRIP}/receive`;

function mockReceive(supa: TSupabaseMock) {
  supa.rpc("get_trip", "trips/detail-returning-cashier");
}

test.describe("Receive trip", () => {
  test.use({ user: "cashier" });

  test("shows what the rider took out and starts the counts at what is expected back", async ({ page, supa }) => {
    mockReceive(supa);

    await page.goto(RECEIVE_URL);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Loaded 11 Dec 2026, 5:27 AM");
    await expect(page.getByTestId("trip-receive-status")).toHaveText("Returning");
    await expect(page.getByTestId(`trip-receive-line-${ROUND_REFILL}`)).toContainText("Round Container Refill");
    await expect(page.getByTestId(`trip-receive-line-${ROUND_REFILL}`)).toContainText("Loaded 17, expected 6 full, 11 empty");
    await expect(page.getByTestId(`trip-receive-full-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("6");
    await expect(page.getByTestId(`trip-receive-empty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("11");
    await expect(page.getByTestId("trip-receive-expected-cash")).toHaveText("₱140.00");
    await expect(page.getByTestId("trip-receive-pad").getByTestId("money-pad-suggestion")).toHaveText("Use ₱140.00");
  });

  test("keeps each count between zero and what was loaded", async ({ page, supa }) => {
    mockReceive(supa);

    await page.goto(RECEIVE_URL);

    const full = page.getByTestId(`trip-receive-full-${ROUND_REFILL}`);
    const empty = page.getByTestId(`trip-receive-empty-${ROUND_REFILL}`);

    await expect(full.getByTestId("stepper-value")).toHaveText("6");
    for (let step = 0; step < 11; step++) {
      await full.getByTestId("stepper-increment").click();
    }

    await expect(full.getByTestId("stepper-value")).toHaveText("17");
    await expect(full.getByTestId("stepper-increment")).toBeDisabled();

    for (let step = 0; step < 11; step++) {
      await empty.getByTestId("stepper-decrement").click();
    }

    await expect(empty.getByTestId("stepper-value")).toHaveText("0");
    await expect(empty.getByTestId("stepper-decrement")).toBeDisabled();
  });

  test("submits the return with the remitted cash and goes back to the trips", async ({ page, supa }) => {
    mockReceive(supa);
    supa.rpc("receive_trip", "trips/receive-cashier");
    supa.rpc("list_trips", "trips/list-cashier");
    supa.rpc("list_employee_options", "employees/riders-cashier");

    await page.goto(RECEIVE_URL);
    await page.getByTestId("trip-receive-pad").getByTestId("money-pad-suggestion").click();
    await expect(page.getByTestId("trip-receive-pad").getByTestId("money-pad-value")).toHaveText("₱140.00");
    await page.getByTestId("trip-receive-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page).toHaveURL(/\/cashier\/trips$/);
    await expect(page.getByTestId("trips-table")).toBeVisible();

    expect(supa.calls("receive_trip")).toEqual([
      { id: RETURNING_TRIP, body: { lines: [{ productId: ROUND_REFILL, returnedFull: 6, returnedEmpty: 11 }], cashRemitted: 14000 } },
    ]);
  });

  test("points to the drawer when it is closed and keeps the form", async ({ page, supa, qaGuard }) => {
    mockReceive(supa);
    supa.rpc("receive_trip", "trips/receive-drawer-closed-multi");
    supa.rpc("get_current_drawer", { fixture: "drawer/current-cashier", transform: () => null });
    supa.rpc("list_consumables", "consumables/list");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/receive_trip/ });

    await page.goto(RECEIVE_URL);
    await page.getByTestId("trip-receive-submit").click();

    await expect(page.getByTestId("trip-receive-alert")).toContainText("Open your drawer first.");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${RETURNING_TRIP}/receive$`));
    await page.getByTestId("trip-receive-open-drawer").click();

    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toHaveText("Closed");
  });

  test("does not offer to receive a trip that is not returning", async ({ page, supa }) => {
    supa.rpc("get_trip", "trips/detail-returned-cashier");

    await page.goto(`/cashier/trips/${RETURNED_TRIP}/receive`);

    await expect(page.getByTestId("trip-receive-status")).toHaveText("Returned");
    await expect(page.getByTestId("trip-receive-not-ready")).toContainText("Only trips the rider has ended can be received.");
    await expect(page.getByTestId("trip-receive-submit")).toHaveCount(0);
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    supa.rpc("get_trip", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_trip/ });

    await page.goto(RECEIVE_URL);
    await expect(page.getByTestId("trip-receive-error")).toContainText("Something went wrong.");

    mockReceive(supa);
    await page.getByTestId("trip-receive-retry").click();

    await expect(page.getByTestId("trip-receive-status")).toHaveText("Returning");
  });
});
