import { readFileSync } from "node:fs";
import type { TReportTable } from "@wrs/contract/report";

import { REPORTS } from "../../../../constants/reports.ts";
import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { hasFrom, hasFromOn } from "../../support/query.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "./errors.ts";

function formatTile(value: number | null, kind: (typeof REPORTS)[number]["kind"]) {
  if (value == null) {
    return "—";
  }

  if (kind === "money") {
    return formatMoney(value);
  }

  return kind === "ppm" ? `${value} ppm` : value.toLocaleString("en-PH");
}

function manilaMonth(iso: string) {
  const [year, month] = new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).split("-");

  return { year: Number(year), month: Number(month) };
}

test.describe("Owner reports index", () => {
  test("shows a tile for every report with its summary value", async ({ page, supa }) => {
    supa.rpc("list_report_summaries", "reports/summaries");

    await page.goto("/owner/reports");
    await expect(page.getByTestId("page-header-title")).toHaveText("Reports");

    const summaries = supa.fixture("list_report_summaries", "reports/summaries");

    for (const report of REPORTS) {
      const summary = summaries.find(({ slug }) => slug === report.slug);

      await expect(page.getByTestId(`report-tile-${report.slug}`)).toContainText(report.title);
      await expect(page.getByTestId(`report-tile-${report.slug}`)).toContainText(summary == null ? "…" : formatTile(summary.value, report.kind));
    }
  });

  test("a tile opens its report", async ({ page, supa }) => {
    supa.rpc("list_report_summaries", "reports/summaries");
    supa.rpc("get_report", "reports/sales");

    await page.goto("/owner/reports");
    await expect(page.getByTestId("report-tile-sales")).not.toContainText("…");
    await page.getByTestId("report-tile-sales").click();

    await expect(page).toHaveURL(/\/owner\/reports\/sales$/);
    await expect(page.getByTestId("panel-title")).toHaveText("Sales");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_report_summaries/ });
    supa.rpc("list_report_summaries", SERVER_ERROR);

    await page.goto("/owner/reports");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_report_summaries", "reports/summaries");
    await page.getByRole("button", { name: "Retry" }).click();

    await expect(page.getByTestId("report-tile-sales")).toBeVisible();
  });
});

test.describe("Owner report detail", () => {
  test.use({ viewport: { width: 1600, height: 936 } });

  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  for (const report of REPORTS) {
    test(`${report.slug} renders its columns and rows`, async ({ page, supa }) => {
      supa.rpc("get_report", `reports/${report.slug}`);

      await page.goto(`/owner/reports/${report.slug}`);
      await expect(page.getByTestId("panel-title")).toHaveText(report.title);
      await expect(page.getByTestId("panel-count")).toBeVisible();

      const table: TReportTable = supa.fixture("get_report", `reports/${report.slug}`);
      const [firstRow] = table.rows;
      const textColumn = table.columns.find(({ format }) => format === "text");

      await expect(page.getByTestId("panel-count")).toHaveText(`${table.rows.length} ${table.rows.length === 1 ? "record" : "records"}`);
      await expect(page.getByTestId("report-export-csv")).toBeEnabled();

      if (firstRow == null) {
        await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No rows in this range");
      } else if (textColumn != null && typeof firstRow[textColumn.key] === "string") {
        await expect(page.getByTestId(`cell-0-${textColumn.key}`)).toHaveText(String(firstRow[textColumn.key]));
      }

      for (const column of table.columns) {
        await expect(page.getByRole("columnheader", { name: column.label, exact: true })).toBeVisible();
      }

      expect(supa.calls("get_report")).toEqual([{ slug: report.slug, query: expect.any(Object) }]);
    });
  }

  test("an empty report shows the widen-the-range empty state", async ({ page, supa }) => {
    supa.rpc("get_report", { fixture: "reports/sales", transform: (body): TReportTable => ({ ...body, rows: [] }) });

    await page.goto("/owner/reports/sales");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No rows in this range");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText("Widen the date range to see more results.");
  });

  test("an unknown report slug shows Report not found", async ({ page }) => {
    await page.goto("/owner/reports/not-a-report");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Report not found");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_report/ });
    supa.rpc("get_report", SERVER_ERROR);

    await page.goto("/owner/reports/sales");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("get_report", "reports/sales");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId("panel-count")).toBeVisible();
  });

  test("Export CSV downloads the report as <slug>.csv with the server's CSV", async ({ page, supa }) => {
    supa.rpc("get_report", "reports/sales");
    supa.rpc("report_csv", "reports/csv-sales");

    await page.goto("/owner/reports/sales");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const downloading = page.waitForEvent("download");

    await page.getByTestId("report-export-csv").click();

    const download = await downloading;
    const path = await download.path();
    const csv = supa.fixture("report_csv", "reports/csv-sales");

    expect(download.suggestedFilename()).toBe("sales.csv");
    expect(readFileSync(path, "utf8")).toBe(csv);
    expect(supa.calls("report_csv")).toEqual([{ slug: "sales", query: {} }]);
  });

  test("monthly profit exports with the month's first and last day in the file name", async ({ page, supa, capturedAt }) => {
    supa.rpc("get_report", "reports/monthly-profit");
    supa.rpc("report_csv", "reports/csv-monthly-profit");

    await page.goto("/owner/reports/monthly-profit");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const { year, month } = manilaMonth(capturedAt);
    const lastDay = new Date(year, month, 0).getDate();
    const monthText = `${year}-${String(month).padStart(2, "0")}`;
    const downloading = page.waitForEvent("download");

    await page.getByTestId("report-export-csv").click();

    const download = await downloading;

    expect(download.suggestedFilename()).toBe(`monthly-profit_${monthText}-01_${monthText}-${lastDay}.csv`);
    expect(supa.calls("get_report")).toEqual([{ slug: "monthly-profit", query: { from: `${monthText}-01`, to: `${monthText}-${lastDay}` } }]);
  });
});

test.describe("Owner daily digest", () => {
  test.beforeEach(async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
  });

  test("lists the past days and shows today's totals", async ({ page, supa }) => {
    supa.rpc("list_digest_days", "reports/digest-days");
    supa.rpc("list_digest_days", { fixture: "reports/digest-day", when: hasFrom });

    await page.goto("/owner/reports/digest");
    await expect(page.getByTestId("digest-day")).toBeVisible();

    const [today] = supa.fixture("list_digest_days", "reports/digest-day");

    expect(today).toBeDefined();
    await expect(page.getByTestId("digest-cash-sales")).toContainText(formatMoney(today?.salesCash ?? 0));
    await expect(page.getByTestId("digest-credit-sales")).toContainText(formatMoney(today?.salesCredit ?? 0));
    await expect(page.getByTestId("digest-collections")).toContainText(formatMoney(today?.collections ?? 0));
    await expect(page.getByTestId("digest-expenses")).toContainText(formatMoney(today?.expenses ?? 0));
    await expect(page.getByTestId("digest-low-stock")).toContainText(String(today?.lowStockCount));
    await expect(page.getByTestId("digest-tests-due")).toContainText(String(today?.testsDueCount));
  });

  test("picking a past day loads that day's totals", async ({ page, supa }) => {
    supa.rpc("list_digest_days", "reports/digest-days");
    supa.rpc("list_digest_days", { fixture: "reports/digest-day", when: hasFrom });

    await page.goto("/owner/reports/digest");
    await expect(page.getByTestId("digest-day")).toBeVisible();

    const [pastDay] = supa.fixture("list_digest_days", "reports/digest-days");

    expect(pastDay).toBeDefined();
    supa.rpc("list_digest_days", { fixture: "reports/digest-past-day", when: hasFromOn(pastDay?.date) });
    await page.getByTestId(`row-open-${pastDay?.date}`).click();

    await expect(page).toHaveURL(new RegExp(`day=${pastDay?.date}`));
    await expect(page.getByTestId("digest-cash-sales")).toContainText(formatMoney(pastDay?.salesCash ?? 0));
    expect(supa.calls("list_digest_days").at(-1)).toEqual({ query: { from: pastDay?.date, to: pastDay?.date } });
  });

  test("a day with no digest shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_digest_days", "reports/digest-days");
    supa.rpc("list_digest_days", { fixture: "reports/digest-day", when: hasFrom, transform: () => [] });

    await page.goto("/owner/reports/digest");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No digest for that day");
  });

  test("a failed day load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_digest_days/ });
    supa.rpc("list_digest_days", "reports/digest-days");
    supa.rpc("list_digest_days", { ...SERVER_ERROR, when: hasFrom });

    await page.goto("/owner/reports/digest");

    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_digest_days", { fixture: "reports/digest-day", when: hasFrom });
    await page.getByRole("button", { name: "Retry" }).click();

    await expect(page.getByTestId("digest-day")).toBeVisible();
  });
});
