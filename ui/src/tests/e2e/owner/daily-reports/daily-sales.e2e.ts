import { readFile } from "node:fs/promises";
import type { TDailyReportQuery } from "@wrs/contract/dailyReport";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { readPrintProbe, watchPrint } from "./print.ts";

const ROUTE = "/owner/reports/daily-sales";
const PAST_DAY = "2026-11-12";
const EMPTY_DAY = "2026-01-01";
const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const ICE = "00000000-0000-4000-8000-000400000006";
const MARIO = "00000000-0000-4000-8000-000100000003";
const LIGAYA = "00000000-0000-4000-8000-000100000002";

function isOn(date: string) {
  return ({ query }: { query: TDailyReportQuery }) => query.date === date;
}

function manilaDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

test.describe("Owner daily sales report", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    supa.rpc("get_daily_sales_report", "daily-reports/sales-today");
    supa.rpc("get_daily_sales_report", { fixture: "daily-reports/sales-past", when: isOn(PAST_DAY) });
    supa.rpc("get_daily_sales_report", { fixture: "daily-reports/sales-empty", when: isOn(EMPTY_DAY) });
  });

  test("opens on today and shows its totals", async ({ page, supa, capturedAt }) => {
    const today = manilaDay(capturedAt);
    const { totals } = supa.fixture("get_daily_sales_report", "daily-reports/sales-today");

    await page.goto(ROUTE);

    await expect(page.getByTestId("page-header-title")).toHaveText("Daily sales report");
    await expect(page.getByTestId("report-day-toolbar-date")).toHaveValue(today);
    await expect(page.getByTestId("report-day-toolbar-date")).toHaveAttribute("max", today);
    await expect(page.getByTestId("daily-sales-total")).toContainText(formatMoney(totals.amount));
    await expect(page.getByTestId("daily-sales-transactions")).toContainText(String(totals.transactions));
    await expect(page.getByTestId("daily-sales-units")).toContainText(String(totals.units));
    expect(supa.calls("get_daily_sales_report")).toEqual([{ query: { date: today } }]);
  });

  test("a past day shows its totals, channels and payment methods", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("12 Nov 2026");
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱1,390.00");
    await expect(page.getByTestId("daily-sales-transactions")).toContainText("21");
    await expect(page.getByTestId("daily-sales-units")).toContainText("39");

    const channels = page.getByTestId("daily-sales-by-channel");

    await expect(channels.getByTestId("cell-walk_in-channel")).toHaveText("Walk-in");
    await expect(channels.getByTestId("cell-walk_in-transactions")).toHaveText("11");
    await expect(channels.getByTestId("cell-walk_in-units")).toHaveText("20");
    await expect(channels.getByTestId("cell-walk_in-amount")).toHaveText("₱725.00");
    await expect(channels.getByTestId("cell-delivery-channel")).toHaveText("Delivery");
    await expect(channels.getByTestId("cell-delivery-transactions")).toHaveText("10");
    await expect(channels.getByTestId("cell-delivery-amount")).toHaveText("₱665.00");

    const payments = page.getByTestId("daily-sales-by-payment");

    await expect(payments.getByTestId("cell-cash-paymentType")).toHaveText("Cash");
    await expect(payments.getByTestId("cell-cash-transactions")).toHaveText("12");
    await expect(payments.getByTestId("cell-cash-amount")).toHaveText("₱735.00");
    await expect(payments.getByTestId("cell-e_wallet-paymentType")).toHaveText("E-wallet");
    await expect(payments.getByTestId("cell-e_wallet-amount")).toHaveText("₱550.00");
    await expect(payments.getByTestId("cell-credit-paymentType")).toHaveText("Credit");
    await expect(payments.getByTestId("cell-credit-amount")).toHaveText("₱105.00");
  });

  test("a past day shows each product split by walk-in and delivery", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    const products = page.getByTestId("daily-sales-by-product");

    await expect(products.getByTestId("panel-count")).toHaveText("4 records");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-name`)).toHaveText("Round Container Refill");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-walkInQty`)).toHaveText("7");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-deliveryQty`)).toHaveText("19");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-qty`)).toHaveText("26");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-walkInAmount`)).toHaveText("₱245.00");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-deliveryAmount`)).toHaveText("₱665.00");
    await expect(products.getByTestId(`cell-${ROUND_REFILL}-amount`)).toHaveText("₱910.00");
    await expect(products.getByTestId(`cell-${ICE}-name`)).toHaveText("Ice, per bag");
    await expect(products.getByTestId(`cell-${ICE}-deliveryQty`)).toHaveText("0");
    await expect(products.getByTestId(`cell-${ICE}-deliveryAmount`)).toHaveText("₱0.00");
    await expect(products.getByTestId(`cell-${ICE}-walkInAmount`)).toHaveText("₱300.00");
  });

  test("a past day shows each cashier and rider", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    const cashiers = page.getByTestId("daily-sales-by-cashier");
    const riders = page.getByTestId("daily-sales-by-rider");

    await expect(cashiers.getByTestId(`cell-${LIGAYA}-name`)).toHaveText("Ligaya Santos");
    await expect(cashiers.getByTestId(`cell-${LIGAYA}-transactions`)).toHaveText("11");
    await expect(cashiers.getByTestId(`cell-${LIGAYA}-units`)).toHaveText("20");
    await expect(cashiers.getByTestId(`cell-${LIGAYA}-amount`)).toHaveText("₱725.00");
    await expect(riders.getByTestId("panel-count")).toHaveText("3 records");
    await expect(riders.getByTestId(`cell-${MARIO}-name`)).toHaveText("Mario Cruz");
    await expect(riders.getByTestId(`cell-${MARIO}-transactions`)).toHaveText("4");
    await expect(riders.getByTestId(`cell-${MARIO}-units`)).toHaveText("10");
    await expect(riders.getByTestId(`cell-${MARIO}-amount`)).toHaveText("₱350.00");
  });

  test("picking a day asks for that day and picking today again asks for today", async ({ page, supa, capturedAt }) => {
    const today = manilaDay(capturedAt);

    await page.goto(ROUTE);
    await expect(page.getByTestId("daily-sales-total")).toBeVisible();

    await page.getByTestId("report-day-toolbar-date").fill(PAST_DAY);

    await expect(page).toHaveURL(new RegExp(`day=${PAST_DAY}`));
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("12 Nov 2026");
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱1,390.00");

    await page.getByTestId("report-day-toolbar-date").fill(today);

    await expect(page.getByTestId("daily-sales-total")).not.toContainText("₱1,390.00");
    expect(supa.calls("get_daily_sales_report")).toEqual([{ query: { date: today } }, { query: { date: PAST_DAY } }, { query: { date: today } }]);
  });

  test("a day with no sales shows zero totals and an empty state in every list", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${EMPTY_DAY}`);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("1 Jan 2026");
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱0.00");
    await expect(page.getByTestId("daily-sales-transactions")).toContainText("0");
    await expect(page.getByTestId("daily-sales-units")).toContainText("0");
    await expect(page.getByTestId("daily-sales-by-product").getByTestId("empty-state-title")).toHaveText("No sales on this day");
    await expect(page.getByTestId("daily-sales-by-cashier").getByTestId("empty-state-title")).toHaveText("No walk-in sales");
    await expect(page.getByTestId("daily-sales-by-rider").getByTestId("empty-state-title")).toHaveText("No deliveries");
    await expect(page.getByTestId("daily-sales-by-channel").getByTestId("cell-walk_in-amount")).toHaveText("₱0.00");
  });

  test("Download PDF saves the day's report as a PDF named for the day", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱1,390.00");

    const download = page.waitForEvent("download");

    await page.getByTestId("report-day-toolbar-download").click();

    const saved = await download;

    expect(saved.suggestedFilename()).toBe("daily-sales-2026-11-12.pdf");

    const path = await saved.path();
    const pdf = await readFile(path, "latin1");

    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf).toContain("Daily sales report");
    expect(pdf).toContain("12 Nov 2026");
    expect(pdf).toContain("Round Container Refill");
  });

  test("Print builds the PDF and hands it to the print dialog", async ({ page }) => {
    await watchPrint(page);
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱1,390.00");
    await page.getByTestId("report-day-toolbar-print").click();

    await expect.poll(async () => (await readPrintProbe(page)).printCalls).toBe(1);

    const probe = await readPrintProbe(page);

    expect(probe.blobTypes).toEqual(["application/pdf"]);
    expect(probe.blobSizes[0]).toBeGreaterThan(1000);
  });

  test("a failed load shows the error, disables the PDF buttons, and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_daily_sales_report/ });
    supa.rpc("get_daily_sales_report", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-title")).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("report-day-toolbar-download")).toBeDisabled();
    await expect(page.getByTestId("report-day-toolbar-print")).toBeDisabled();

    supa.rpc("get_daily_sales_report", "daily-reports/sales-today");
    await page.getByTestId("daily-sales-retry").click();

    await expect(page.getByTestId("daily-sales-total")).toBeVisible();
    await expect(page.getByTestId("report-day-toolbar-download")).toBeEnabled();
    await expect(page.getByTestId("report-day-toolbar-print")).toBeEnabled();
  });

  test("at 375px wide the report fits without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-sales-total")).toContainText("₱1,390.00");
    await expect(page.getByTestId("daily-sales-by-product")).toBeVisible();

    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

    expect(hasOverflow).toBe(false);
  });
});

test.describe("Owner reports hub daily entries", () => {
  test("Daily sales opens the daily sales report", async ({ page, supa }) => {
    supa.rpc("list_report_summaries", "reports/summaries");
    supa.rpc("get_daily_sales_report", "daily-reports/sales-today");

    await page.goto("/owner/reports");
    await expect(page.getByTestId("report-tile-sales")).not.toContainText("…");
    await page.getByTestId("reports-hub-daily-sales").click();

    await expect(page).toHaveURL(/\/owner\/reports\/daily-sales$/);
    await expect(page.getByTestId("page-header-title")).toHaveText("Daily sales report");
  });

  test("Daily closing opens the daily closing report", async ({ page, supa }) => {
    supa.rpc("list_report_summaries", "reports/summaries");
    supa.rpc("get_daily_closing_report", "daily-reports/closing-today");

    await page.goto("/owner/reports");
    await expect(page.getByTestId("report-tile-sales")).not.toContainText("…");
    await page.getByTestId("reports-hub-daily-closing").click();

    await expect(page).toHaveURL(/\/owner\/reports\/daily-closing$/);
    await expect(page.getByTestId("page-header-title")).toHaveText("Daily closing report");
  });
});
