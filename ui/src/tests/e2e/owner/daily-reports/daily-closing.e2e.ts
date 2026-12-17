import { readFile } from "node:fs/promises";
import type { TDailyReportQuery } from "@wrs/contract/dailyReport";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { readPrintProbe, watchPrint } from "./print.ts";

const ROUTE = "/owner/reports/daily-closing";
const PAST_DAY = "2026-11-12";
const EMPTY_DAY = "2026-01-01";
const SESSION = "73d7a372-010d-4fba-8c01-0d1b2832cfde";

function isOn(date: string) {
  return ({ query }: { query: TDailyReportQuery }) => query.date === date;
}

function manilaDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

test.describe("Owner daily closing report", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    supa.rpc("get_daily_closing_report", "daily-reports/closing-today");
    supa.rpc("get_daily_closing_report", { fixture: "daily-reports/closing-past", when: isOn(PAST_DAY) });
    supa.rpc("get_daily_closing_report", { fixture: "daily-reports/closing-empty", when: isOn(EMPTY_DAY) });
  });

  test("opens on today and shows its station summary", async ({ page, supa, capturedAt }) => {
    const today = manilaDay(capturedAt);
    const { station } = supa.fixture("get_daily_closing_report", "daily-reports/closing-today");

    await page.goto(ROUTE);

    await expect(page.getByTestId("page-header-title")).toHaveText("Daily closing report");
    await expect(page.getByTestId("report-day-toolbar-date")).toHaveValue(today);
    await expect(page.getByTestId("report-day-toolbar-date")).toHaveAttribute("max", today);
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText(formatMoney(station.openingCash));
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText(formatMoney(station.expectedCash));
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText(`${station.sessions} drawer sessions, ${station.openSessions} still open`);
    expect(supa.calls("get_daily_closing_report")).toEqual([{ query: { date: today } }]);
  });

  test("a past day shows every station card with its hint", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("12 Nov 2026");
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText("₱2,000.00");
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText("1 drawer sessions, 0 still open");
    await expect(page.getByTestId("daily-closing-walk-in-sales")).toContainText("₱725.00");
    await expect(page.getByTestId("daily-closing-walk-in-sales")).toContainText("Cash ₱525.00");
    await expect(page.getByTestId("daily-closing-delivery-sales")).toContainText("₱665.00");
    await expect(page.getByTestId("daily-closing-delivery-sales")).toContainText("Cash ₱210.00");
    await expect(page.getByTestId("daily-closing-collections")).toContainText("₱315.00");
    await expect(page.getByTestId("daily-closing-collections")).toContainText("2 payments, outside the drawer ₱0.00");
    await expect(page.getByTestId("daily-closing-drawer-expenses")).toContainText("₱0.00");
    await expect(page.getByTestId("daily-closing-drawer-expenses")).toContainText("Owner expenses ₱15,000.00");
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱2,955.00");
    await expect(page.getByTestId("daily-closing-counted-cash")).toContainText("₱2,925.00");
    await expect(page.getByTestId("daily-closing-counted-cash")).toContainText("Closed sessions");
    await expect(page.getByTestId("daily-closing-variance")).toContainText("-₱30.00");
    await expect(page.getByTestId("daily-closing-variance")).toContainText("Containers out 38, in 39");
  });

  test("collections paid straight to the owner show outside the drawer", async ({ page, supa }) => {
    supa.rpc("get_daily_closing_report", {
      fixture: "daily-reports/closing-past",
      when: isOn(PAST_DAY),
      transform: (body) => ({ ...body, station: { ...body.station, ownerCollections: { count: 1, cash: 0, eWallet: 5000, total: 5000 } } }),
    });

    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    await expect(page.getByTestId("daily-closing-collections")).toContainText("₱315.00");
    await expect(page.getByTestId("daily-closing-collections")).toContainText("2 payments, outside the drawer ₱50.00");
  });

  test("a past day lists the closed drawer session with its counted cash and variance", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    const sessions = page.getByTestId("daily-closing-sessions");

    await expect(sessions.getByTestId("panel-count")).toHaveText("1 record");
    await expect(sessions.getByTestId(`cell-${SESSION}-cashierName`)).toHaveText("Ligaya Santos");
    await expect(sessions.getByTestId(`cell-${SESSION}-openedAt`)).toHaveText("7:00 AM");
    await expect(sessions.getByTestId(`cell-${SESSION}-closedAt`)).toHaveText("7:00 PM");
    await expect(sessions.getByTestId(`cell-${SESSION}-openingCash`)).toHaveText("₱2,000.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-sales`)).toHaveText("₱725.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-collections`)).toHaveText("₱315.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-drawerExpenses`)).toHaveText("₱0.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-expectedCash`)).toHaveText("₱2,955.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-countedCash`)).toHaveText("₱2,925.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-variance`)).toHaveText("Short ₱30.00");
    await expect(sessions.getByTestId(`cell-${SESSION}-containersOut`)).toHaveText("38");
    await expect(sessions.getByTestId(`cell-${SESSION}-containersIn`)).toHaveText("39");
  });

  test("a drawer still open shows Open and no counted cash or variance", async ({ page, supa }) => {
    supa.rpc("get_daily_closing_report", {
      fixture: "daily-reports/closing-past",
      when: isOn(PAST_DAY),
      transform: (body) => ({
        ...body,
        station: { ...body.station, openSessions: 1, countedCash: 0, variance: 0 },
        sessions: body.sessions.map((session) => ({ ...session, closedAt: null, countedCash: null, variance: null })),
      }),
    });

    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    const sessions = page.getByTestId("daily-closing-sessions");

    await expect(sessions.getByTestId(`cell-${SESSION}-closedAt`)).toHaveText("Open");
    await expect(sessions.getByTestId(`cell-${SESSION}-countedCash`)).toHaveText("-");
    await expect(sessions.getByTestId(`cell-${SESSION}-variance`)).toHaveText("-");
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText("1 drawer sessions, 1 still open");
  });

  test("a count that matches shows Matches in the session and a zero variance card", async ({ page, supa }) => {
    supa.rpc("get_daily_closing_report", {
      fixture: "daily-reports/closing-past",
      when: isOn(PAST_DAY),
      transform: (body) => ({
        ...body,
        station: { ...body.station, variance: 0 },
        sessions: body.sessions.map((session) => ({ ...session, variance: 0 })),
      }),
    });

    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    await expect(page.getByTestId("daily-closing-sessions").getByTestId(`cell-${SESSION}-variance`)).toHaveText("Matches");
    await expect(page.getByTestId("daily-closing-variance")).toContainText("₱0.00");
  });

  test("a past day lists the container counts per type", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);

    const containers = page.getByTestId("daily-closing-containers");

    await expect(containers.getByTestId("cell-round-containerType")).toHaveText("round");
    await expect(containers.getByTestId("cell-round-openingFull")).toHaveText("3");
    await expect(containers.getByTestId("cell-round-openingEmpty")).toHaveText("152");
    await expect(containers.getByTestId("cell-round-out")).toHaveText("38");
    await expect(containers.getByTestId("cell-round-in")).toHaveText("39");
    await expect(containers.getByTestId("cell-round-closingFull")).toHaveText("5");
    await expect(containers.getByTestId("cell-round-closingEmpty")).toHaveText("151");
    await expect(containers.getByTestId("cell-slim-openingEmpty")).toHaveText("80");
    await expect(containers.getByTestId("cell-slim-out")).toHaveText("0");
  });

  test("picking a day asks for that day and picking today again asks for today", async ({ page, supa, capturedAt }) => {
    const today = manilaDay(capturedAt);

    await page.goto(ROUTE);
    await expect(page.getByTestId("daily-closing-station")).toBeVisible();

    await page.getByTestId("report-day-toolbar-date").fill(PAST_DAY);

    await expect(page).toHaveURL(new RegExp(`day=${PAST_DAY}`));
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("12 Nov 2026");
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱2,955.00");

    await page.getByTestId("report-day-toolbar-date").fill(today);

    await expect(page.getByTestId("daily-closing-expected-cash")).not.toContainText("₱2,955.00");
    expect(supa.calls("get_daily_closing_report")).toEqual([{ query: { date: today } }, { query: { date: PAST_DAY } }, { query: { date: today } }]);
  });

  test("a day with no drawer shows zero cards and the empty session list", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${EMPTY_DAY}`);

    await expect(page.getByTestId("page-header-subtitle")).toHaveText("1 Jan 2026");
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText("0 drawer sessions, 0 still open");
    await expect(page.getByTestId("daily-closing-opening-cash")).toContainText("₱0.00");
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱0.00");
    await expect(page.getByTestId("daily-closing-variance")).toContainText("₱0.00");
    await expect(page.getByTestId("daily-closing-sessions").getByTestId("empty-state-title")).toHaveText("No drawer sessions on this day");
    await expect(page.getByTestId("daily-closing-containers").getByTestId("cell-round-closingEmpty")).toHaveText("0");
  });

  test("no container types shows the empty state", async ({ page, supa }) => {
    supa.rpc("get_daily_closing_report", {
      fixture: "daily-reports/closing-empty",
      when: isOn(EMPTY_DAY),
      transform: (body) => ({ ...body, containers: [] }),
    });

    await page.goto(`${ROUTE}?day=${EMPTY_DAY}`);

    await expect(page.getByTestId("daily-closing-containers").getByTestId("empty-state-title")).toHaveText("No container types");
  });

  test("Download PDF saves the day's report as a PDF named for the day", async ({ page }) => {
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱2,955.00");

    const download = page.waitForEvent("download");

    await page.getByTestId("report-day-toolbar-download").click();

    const saved = await download;

    expect(saved.suggestedFilename()).toBe("daily-closing-2026-11-12.pdf");

    const pdf = await readFile(await saved.path(), "latin1");

    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf).toContain("Daily closing report");
    expect(pdf).toContain("12 Nov 2026");
    expect(pdf).toContain("Station summary");
    expect(pdf).toContain("Ligaya Santos");
  });

  test("Print builds the PDF and hands it to the print dialog", async ({ page }) => {
    await watchPrint(page);
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱2,955.00");
    await page.getByTestId("report-day-toolbar-print").click();

    await expect.poll(async () => (await readPrintProbe(page)).printCalls).toBe(1);

    const probe = await readPrintProbe(page);

    expect(probe.blobTypes).toEqual(["application/pdf"]);
    expect(probe.blobSizes[0]).toBeGreaterThan(1000);
  });

  test("a failed load shows the error, disables the PDF buttons, and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_daily_closing_report/ });
    supa.rpc("get_daily_closing_report", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-title")).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("report-day-toolbar-download")).toBeDisabled();
    await expect(page.getByTestId("report-day-toolbar-print")).toBeDisabled();

    supa.rpc("get_daily_closing_report", "daily-reports/closing-today");
    await page.getByTestId("daily-closing-retry").click();

    await expect(page.getByTestId("daily-closing-station")).toBeVisible();
    await expect(page.getByTestId("report-day-toolbar-download")).toBeEnabled();
    await expect(page.getByTestId("report-day-toolbar-print")).toBeEnabled();
  });

  test("at 375px wide the report fits without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${ROUTE}?day=${PAST_DAY}`);
    await expect(page.getByTestId("daily-closing-expected-cash")).toContainText("₱2,955.00");
    await expect(page.getByTestId("daily-closing-sessions")).toBeVisible();

    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

    expect(hasOverflow).toBe(false);
  });
});
