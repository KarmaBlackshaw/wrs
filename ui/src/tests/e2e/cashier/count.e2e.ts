import { expect, test, type TSupabaseMock } from "../support/test.ts";

function mockCount(supa: TSupabaseMock) {
  supa.rpc("list_container_types", "container-types/list-cashier");
  supa.rpc("list_holdings", "holdings/station-cashier");
}

test.describe("Daily count", () => {
  test.use({ user: "cashier" });

  test("starts every count at the expected station holdings", async ({ page, supa }) => {
    mockCount(supa);

    await page.goto("/cashier/count");

    await expect(page.getByTestId("count-expected-round")).toHaveText("Expected 4 full, 126 empty");
    await expect(page.getByTestId("count-full-round").getByTestId("stepper-value")).toHaveText("4");
    await expect(page.getByTestId("count-empty-round").getByTestId("stepper-value")).toHaveText("126");
    await expect(page.getByTestId("count-full-variance-round")).toHaveText("Matches");
    await expect(page.getByTestId("count-empty-variance-round")).toHaveText("Matches");
    await expect(page.getByTestId("count-expected-slim")).toHaveText("Expected 0 full, 80 empty");
    await expect(page.getByTestId("count-full-slim").getByTestId("stepper-decrement")).toBeDisabled();
    await expect(page.getByTestId("count-empty-variance-slim")).toHaveText("Matches");
  });

  test("shows the variance against the expected holdings as the counts change", async ({ page, supa }) => {
    mockCount(supa);

    await page.goto("/cashier/count");
    await page.getByTestId("count-full-round").getByTestId("stepper-increment").click();
    await expect(page.getByTestId("count-full-variance-round")).toHaveText("1 off");

    const empty = page.getByTestId("count-empty-round");

    await empty.getByTestId("stepper-decrement").click();
    await empty.getByTestId("stepper-decrement").click();
    await expect(empty.getByTestId("stepper-value")).toHaveText("124");
    await expect(page.getByTestId("count-empty-variance-round")).toHaveText("-2 off");
    await page.getByTestId("count-full-round").getByTestId("stepper-decrement").click();
    await expect(page.getByTestId("count-full-variance-round")).toHaveText("Matches");
  });

  test("submits the counts and returns to the drawer", async ({ page, supa }) => {
    mockCount(supa);
    supa.rpc("create_counts", "containers/counts-create-cashier");
    supa.rpc("get_current_drawer", "drawer/current-cashier");
    supa.rpc("list_consumables", "consumables/list");

    await page.goto("/cashier/count");
    await page.getByTestId("count-full-round").getByTestId("stepper-increment").click();
    await expect(page.getByTestId("count-full-variance-round")).toHaveText("1 off");
    await page.getByTestId("count-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page).toHaveURL(/\/cashier$/);
    await expect(page.getByTestId("drawer-status")).toHaveText("Open");

    expect(supa.calls("create_counts")).toEqual([
      {
        body: {
          counts: [
            { containerType: "round", full: 5, empty: 126 },
            { containerType: "slim", full: 0, empty: 80 },
          ],
        },
      },
    ]);
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    mockCount(supa);
    supa.rpc("list_holdings", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_holdings/ });

    await page.goto("/cashier/count");

    await expect(page.getByTestId("count-error")).toContainText("Something went wrong.");
    await expect(page.getByTestId("count-submit")).toBeDisabled();

    supa.rpc("list_holdings", "holdings/station-cashier");
    await page.getByTestId("count-retry").click();

    await expect(page.getByTestId("count-expected-round")).toHaveText("Expected 4 full, 126 empty");
    await expect(page.getByTestId("count-submit")).toBeEnabled();
  });
});
