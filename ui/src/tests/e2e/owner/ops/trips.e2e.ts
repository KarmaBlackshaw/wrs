import { expect, test } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";

const OPEN_ROW = "data-table-row-b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8";
const RETURNED_ROW = "data-table-row-cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4";

test.describe("Owner trips", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_employee_options", "employees/rider-options");
  });

  test("lists trips with cash and variance", async ({ page, supa }) => {
    supa.rpc("list_trips", "trips/list");

    await page.goto("/owner/trips");

    await expect(page.getByTestId("panel-count")).toHaveText("95 records");
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 95");

    const open = page.getByTestId(OPEN_ROW);

    await expect(open).toContainText("Mario Cruz");
    await expect(open).toContainText("Open");
    await expect(open.getByTestId("cell-b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8-expectedCash")).toHaveText("₱205.00");
    await expect(open.getByTestId("cell-b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8-cashRemitted")).toHaveText("-");
    await expect(open.getByTestId("cell-b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8-cashVariance")).toHaveText("-");

    const returned = page.getByTestId(RETURNED_ROW);

    await expect(returned).toContainText("Corazon Villanueva");
    await expect(returned).toContainText("Returned");
    await expect(returned.getByTestId("cell-cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4-cashRemitted")).toHaveText("₱105.00");
    await expect(returned.getByTestId("cell-cfde2a9c-f1f0-44f6-91c3-f6e8076f84d4-cashVariance")).toHaveText("₱0.00");
  });

  test("filtering by status asks for that status", async ({ page, supa }) => {
    supa.rpc("list_trips", "trips/list");
    supa.rpc("list_trips", { fixture: "trips/open", when: hasQuery({ status: "open" }) });

    await page.goto("/owner/trips");
    await expect(page.getByTestId("panel-count")).toHaveText("95 records");
    await page.getByTestId("owner-trips-filter-status").click();
    await page.getByTestId("select-option-open").click();

    await expect(page).toHaveURL(/status=open/);
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(OPEN_ROW)).toBeVisible();
    await expect(page.getByTestId(RETURNED_ROW)).toHaveCount(0);
    expect(supa.calls("list_trips").at(-1)).toEqual({ query: { status: "open", page: 1, pageSize: 20 } });
  });

  test("no trips match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_trips", { fixture: "trips/list", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/trips");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No trips match");
  });
});
