import { expect, test, type TSupabaseMock } from "../support/test.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";

const SLIM_REFILL = "00000000-0000-4000-8000-000400000002";

const CORAZON = "00000000-0000-4000-8000-000100000007";

function mockNewTrip(supa: TSupabaseMock) {
  supa.rpc("list_employee_options", "employees/riders-available-cashier");
  supa.rpc("list_products", "products/list-cashier");
  supa.rpc("list_container_types", "container-types/list-cashier");
  supa.rpc("list_holdings", "holdings/station-cashier");
}

test.describe("New load-out", () => {
  test.use({ user: "cashier" });

  test("offers the available riders and only the products riders can deliver", async ({ page, supa }) => {
    mockNewTrip(supa);

    await page.goto("/cashier/trips/new");

    await expect(page.getByTestId("trip-new-rider")).toHaveText("Demo Owner");
    await expect(page.getByTestId(`trip-new-product-${ROUND_REFILL}`)).toContainText("Round Container Refill");
    await expect(page.getByTestId(`trip-new-stock-${ROUND_REFILL}`)).toHaveText("130 in stock");
    await expect(page.getByTestId(`trip-new-product-${SLIM_REFILL}`)).toHaveCount(0);
    await expect(page.getByTestId("trip-new-submit")).toBeDisabled();
  });

  test("loads the rider out and returns to the trips", async ({ page, supa }) => {
    mockNewTrip(supa);
    supa.rpc("load_out_trip", "trips/load-out-cashier");

    await page.goto("/cashier/trips/new");
    await expect(page.getByTestId("trip-new-rider")).toHaveText("Demo Owner");
    await page.getByTestId("trip-new-rider").click();
    await page.getByTestId(`select-option-${CORAZON}`).click();
    await expect(page.getByTestId("trip-new-rider")).toHaveText("Corazon Villanueva");

    const qty = page.getByTestId(`trip-new-qty-${ROUND_REFILL}`);

    for (let step = 0; step < 5; step++) {
      await qty.getByTestId("stepper-increment").click();
    }

    await expect(qty.getByTestId("stepper-value")).toHaveText("5");
    supa.rpc("list_trips", "trips/list-cashier");
    supa.rpc("list_employee_options", "employees/riders-cashier");
    await page.getByTestId("trip-new-submit").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Rider: Corazon Villanueva Round Container Refill x 5");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Trip loaded out");
    await expect(page).toHaveURL(/\/cashier\/trips$/);
    await expect(page.getByTestId("trips-table")).toBeVisible();
    expect(supa.calls("load_out_trip")).toEqual([{ body: { riderId: CORAZON, lines: [{ productId: ROUND_REFILL, loaded: 5 }] } }]);
  });

  test("cancelling the confirmation sends nothing", async ({ page, supa }) => {
    mockNewTrip(supa);

    await page.goto("/cashier/trips/new");
    await page.getByTestId(`trip-new-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await page.getByTestId("trip-new-submit").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    await expect(page).toHaveURL(/\/cashier\/trips\/new$/);
    expect(supa.calls("load_out_trip")).toEqual([]);
  });

  test("keeps the form and shows the error when the rider already has a trip", async ({ page, supa, qaGuard }) => {
    mockNewTrip(supa);
    supa.rpc("load_out_trip", "trips/load-out-open-exists-cashier");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/load_out_trip/ });

    await page.goto("/cashier/trips/new");
    await page.getByTestId(`trip-new-qty-${ROUND_REFILL}`).getByTestId("stepper-increment").click();
    await page.getByTestId("trip-new-submit").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("trip-new-alert")).toHaveText("This rider already has a trip in progress.");
    await expect(page).toHaveURL(/\/cashier\/trips\/new$/);
    await expect(page.getByTestId(`trip-new-qty-${ROUND_REFILL}`).getByTestId("stepper-value")).toHaveText("1");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("stops the quantity at what the station has in stock", async ({ page, supa }) => {
    mockNewTrip(supa);

    supa.rpc("list_holdings", {
      fixture: "holdings/station-cashier",
      transform: (holdings) => ({ ...holdings, items: holdings.items.map((item) => (item.containerType === "round" ? { ...item, full: 1, empty: 0 } : item)) }),
    });

    await page.goto("/cashier/trips/new");
    await expect(page.getByTestId(`trip-new-stock-${ROUND_REFILL}`)).toHaveText("1 in stock");

    const qty = page.getByTestId(`trip-new-qty-${ROUND_REFILL}`);

    await qty.getByTestId("stepper-increment").click();

    await expect(qty.getByTestId("stepper-value")).toHaveText("1");
    await expect(qty.getByTestId("stepper-increment")).toBeDisabled();
  });

  test("says so when every rider already has an open trip", async ({ page, supa }) => {
    mockNewTrip(supa);
    supa.rpc("list_employee_options", { fixture: "employees/riders-available-cashier", transform: () => [] });

    await page.goto("/cashier/trips/new");

    await expect(page.getByTestId("trip-new-no-riders")).toContainText("Every rider already has an open trip.");
    await expect(page.getByTestId("trip-new-rider")).toHaveCount(0);
    await expect(page.getByTestId("trip-new-submit")).toBeDisabled();
  });

  test("shows the rider load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockNewTrip(supa);
    supa.rpc("list_employee_options", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_employee_options/ });

    await page.goto("/cashier/trips/new");
    await expect(page.getByTestId("trip-new-riders-error")).toContainText("Something went wrong.");

    supa.rpc("list_employee_options", "employees/riders-available-cashier");
    await page.getByTestId("trip-new-riders-retry").click();

    await expect(page.getByTestId("trip-new-rider")).toHaveText("Demo Owner");
  });
});
