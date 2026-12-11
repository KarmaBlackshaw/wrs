import { expect, test } from "./support/test.ts";

test.describe("Smoke", () => {
  test("owner lands on the dashboard signed in", async ({ page, supa }) => {
    supa.rpc("get_dashboard", "dashboard/owner");
    supa.rpc("list_report_summaries", "reports/summaries");

    await page.goto("/");

    await expect(page).toHaveURL(/\/owner$/);
    await expect(page.getByTestId("page-header-title")).toHaveText("Dashboard");
    await expect(page.getByTestId("dashboard-cash-sales")).toBeVisible();
  });
});
