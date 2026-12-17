import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { hasQuery } from "../../support/query.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../pricing/errors.ts";
import { capturedFixture } from "../../support/capturedFixture.ts";

const VILLARUEL = "00000000-0000-4000-8000-000300000002";

const AGING_TEXT = { current: "Current", "7": "7 days", "15": "15 days", "30+": "30+ days" };

test.describe("Owner receivables list", () => {
  test("shows the totals and every customer with balance, limit and aging", async ({ page, supa }) => {
    supa.rpc("list_receivables", "receivables/list");

    await page.goto("/owner/receivables");
    await expect(page.getByTestId("owner-receivables-stats")).toBeVisible();

    const { items, totals, total } = supa.fixture("list_receivables", "receivables/list");

    await expect(page.getByTestId("owner-receivables-stats")).toContainText(`Total receivable${formatMoney(totals.balance)}${totals.customers} customers`);
    await expect(page.getByTestId("owner-receivables-stats")).toContainText(`Current${formatMoney(totals.buckets.current)}`);
    await expect(page.getByTestId("owner-receivables-stats")).toContainText(`7 days${formatMoney(totals.buckets["7"])}`);
    await expect(page.getByTestId("panel-count")).toHaveText(`${total} ${total === 1 ? "record" : "records"}`);
    expect(items.length).toBeGreaterThan(1);

    for (const item of items) {
      const row = page.getByTestId(`data-table-row-${item.customerId}`);

      await expect(row).toContainText(item.name);
      await expect(row).toContainText(item.phone);
      await expect(row.getByTestId(`cell-${item.customerId}-creditBalance`)).toHaveText(formatMoney(item.creditBalance));
      await expect(row.getByTestId(`cell-${item.customerId}-creditLimit`)).toHaveText(item.creditLimit != null ? formatMoney(item.creditLimit) : "—");
      await expect(row.getByTestId(`cell-${item.customerId}-agingBucket`)).toHaveText(item.agingBucket != null ? AGING_TEXT[item.agingBucket] : "—");
    }

    expect(supa.calls("list_receivables")).toEqual([{ query: { page: 1 } }]);
  });

  test("searching asks for that text and clearing it asks for everyone again", async ({ page, supa }) => {
    supa.rpc("list_receivables", "receivables/list");
    supa.rpc("list_receivables", { fixture: "receivables/list-search", when: hasQuery({ q: "Villaruel" }) });

    await page.goto("/owner/receivables");
    await expect(page.getByTestId(`data-table-row-${VILLARUEL}`)).toBeVisible();

    const everyone = supa.fixture("list_receivables", "receivables/list");

    await page.getByTestId("owner-receivables-search").fill("Villaruel");

    const matches = await capturedFixture(supa, "list_receivables", "receivables/list-search");

    await expect(page).toHaveURL(/q=Villaruel/);
    await expect(page.getByTestId("panel-count")).toHaveText(`${matches.total} ${matches.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`data-table-row-${VILLARUEL}`)).toBeVisible();
    expect(matches.total).toBeLessThan(everyone.total);
    expect(supa.calls("list_receivables").at(-1)).toEqual({ query: { q: "Villaruel", page: 1 } });

    await page.getByTestId("owner-receivables-search").fill("");

    await expect(page.getByTestId("panel-count")).toHaveText(`${everyone.total} records`);
    expect(supa.calls("list_receivables").at(-1)).toEqual({ query: { page: 1 } });
  });

  test("filtering by aging asks for that bucket and the chip clears it", async ({ page, supa }) => {
    supa.rpc("list_receivables", "receivables/list");
    supa.rpc("list_receivables", { fixture: "receivables/list-aging", when: hasQuery({ aging: "7" }) });

    await page.goto("/owner/receivables");
    await expect(page.getByTestId(`data-table-row-${VILLARUEL}`)).toBeVisible();

    const everyone = supa.fixture("list_receivables", "receivables/list");
    await page.getByTestId("filter-chip-aging").click();
    await page.getByTestId("filter-panel-aging").getByTestId("segmented-control-7").click();

    const aged = await capturedFixture(supa, "list_receivables", "receivables/list-aging");

    await expect(page).toHaveURL(/aging=7/);
    await expect(page.getByTestId("filter-chip-aging")).toContainText("7 days");
    await expect(page.getByTestId("panel-count")).toHaveText(`${aged.total} ${aged.total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${VILLARUEL}-agingBucket`)).toHaveText("7 days");
    expect(aged.total).toBeLessThan(everyone.total);
    expect(supa.calls("list_receivables").at(-1)).toEqual({ query: { aging: "7", page: 1 } });

    await page.getByTestId("filter-chip-clear-aging").click();

    await expect(page.getByTestId("panel-count")).toHaveText(`${everyone.total} records`);
    expect(supa.calls("list_receivables").at(-1)).toEqual({ query: { page: 1 } });
  });

  test("no receivables match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_receivables", { fixture: "receivables/list", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/receivables");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No receivables match your filters");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receivables/ });
    supa.rpc("list_receivables", SERVER_ERROR);

    await page.goto("/owner/receivables");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_receivables", "receivables/list");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(`data-table-row-${VILLARUEL}`)).toBeVisible();
    expect(supa.calls("list_receivables")).toHaveLength(2);
  });

  test("more customers than a page shows the range and asks for the next page", async ({ page, supa }) => {
    supa.rpc("list_receivables", { fixture: "receivables/list", transform: (body) => ({ ...body, total: body.pageSize * 2 + 1 }) });

    await page.goto("/owner/receivables");

    const { pageSize } = supa.fixture("list_receivables", "receivables/list");
    const total = pageSize * 2 + 1;

    await expect(page.getByTestId("pagination-summary")).toHaveText(`1–${pageSize} of ${total}`);
    await expect(page.getByTestId("pagination-prev")).toBeDisabled();

    await page.getByTestId("pagination-next").click();

    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByTestId("pagination-summary")).toHaveText(`${pageSize + 1}–${pageSize * 2} of ${total}`);
    expect(supa.calls("list_receivables").at(-1)).toEqual({ query: { page: 2 } });
  });

  test("opening a customer goes to their ledger", async ({ page, supa }) => {
    supa.rpc("list_receivables", "receivables/list");
    supa.rpc("get_customer_ledger", "receivables/ledger");

    await page.goto("/owner/receivables");
    await expect(page.getByTestId(`data-table-row-${VILLARUEL}`)).toBeVisible();
    await page.getByTestId(`row-open-${VILLARUEL}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/receivables/${VILLARUEL}$`));
    await expect(page.getByTestId("page-header-title")).toHaveText("Mang Tomas Villaruel");
  });
});
