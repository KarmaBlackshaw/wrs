import { expect, test } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";

const WALK_IN_ROW = "data-table-row-e3a08ae1-a26b-4692-bc0d-66b61822f9a7";
const VOID_PENDING_ROW = "data-table-row-4f8c964e-aa5e-458f-8356-363574701146";
const DELIVERY_ROW = "data-table-row-00000000-0000-4000-8000-001300000313";

test.describe("Owner sales", () => {
  test("lists sales with their totals", async ({ page, supa }) => {
    supa.rpc("list_sales", "sales/list");

    await page.goto("/owner/sales");

    await expect(page.getByTestId("panel-count")).toHaveText("756 records");
    await expect(page.getByTestId("sales-totals-count")).toHaveText("747 sales");
    await expect(page.getByTestId("sales-totals-amount")).toHaveText("₱52,585.00");
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 756");

    const walkIn = page.getByTestId(WALK_IN_ROW);

    await expect(walkIn).toContainText("11 Dec 2026, 5:27 AM");
    await expect(walkIn).toContainText("Walk-in");
    await expect(walkIn).toContainText("5× Bottled Water 500mL");
    await expect(walkIn).toContainText("₱75.00");
    await expect(walkIn).toContainText("Cash");
    await expect(walkIn.getByTestId("row-actions-item-void")).toBeAttached();

    const delivery = page.getByTestId(DELIVERY_ROW);

    await expect(delivery).toContainText("Delivery");
    await expect(delivery).toContainText("Estrella Manalo");
    await expect(delivery).toContainText("2× Round Container Refill");
    await expect(delivery).toContainText("Credit");

    const voidPending = page.getByTestId(VOID_PENDING_ROW);

    await expect(voidPending).toContainText("Void pending");
    await expect(voidPending.getByTestId("row-actions-item-void")).toHaveCount(0);
  });

  test("filtering by payment type asks for that payment type", async ({ page, supa }) => {
    supa.rpc("list_sales", "sales/list");
    supa.rpc("list_sales", { fixture: "sales/credit", when: hasQuery({ paymentType: "credit" }) });

    await page.goto("/owner/sales");
    await expect(page.getByTestId("panel-count")).toHaveText("756 records");
    await page.getByTestId("filter-chip-payment").click();
    await page.getByTestId("filter-panel-payment").getByTestId("segmented-control-credit").click();

    await expect(page).toHaveURL(/paymentType=credit/);
    await expect(page.getByTestId("filter-chip-payment")).toContainText("Credit");
    await expect(page.getByTestId("panel-count")).not.toHaveText("756 records");
    await expect(page.getByTestId("data-table-row-00000000-0000-4000-8000-001300000313")).toContainText("Credit");
    await expect(page.getByTestId(WALK_IN_ROW)).toHaveCount(0);
    expect(supa.calls("list_sales").at(-1)).toEqual({ query: { paymentType: "credit", page: 1, pageSize: 20 } });

    await page.getByTestId("filter-chip-clear-payment").click();

    await expect(page.getByTestId("panel-count")).toHaveText("756 records");
    await expect(page.getByTestId(WALK_IN_ROW)).toBeVisible();
  });

  test("the next page asks for page 2", async ({ page, supa }) => {
    supa.rpc("list_sales", "sales/list");
    supa.rpc("list_sales", { fixture: "sales/list-page-2", when: hasQuery({ page: 2 }) });

    await page.goto("/owner/sales");
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 756");
    await page.getByTestId("pagination-next").click();

    await expect(page.getByTestId("pagination-summary")).toHaveText("21–40 of 756");
    await expect(page.getByTestId(WALK_IN_ROW)).toHaveCount(0);
    expect(supa.calls("list_sales").at(-1)).toEqual({ query: { page: 2, pageSize: 20 } });
  });

  test("no sales match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_sales", {
      fixture: "sales/list",
      transform: (body) => ({ ...body, total: 0, items: [], totals: { count: 0, amount: 0 } }),
    });

    await page.goto("/owner/sales");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No sales match these filters");
    await expect(page.getByTestId("sales-totals-count")).toHaveText("0 sales");
  });
});
