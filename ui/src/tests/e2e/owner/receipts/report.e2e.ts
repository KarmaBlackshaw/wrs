import { readFile } from "node:fs/promises";
import { filePathOrSkip } from "../../support/backend.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { HARDWARE, JOLLIBEE, SHELL, serveReceiptPhotos, withReceipts, withReportItems } from "./support.ts";

const ROUTE = "/owner/receipts";

function manilaDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

function hasScope(scope: string) {
  return ({ query }: { query: { scope?: string } }) => query.scope === scope;
}

test.describe("Owner receipts report sheet", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    supa.rpc("list_receipt_options", "receipts/options");
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
    supa.rpc("get_receipt_report", { fixture: "receipts/report", transform: (body) => withReportItems(body) });
    serveReceiptPhotos(supa);
  });

  test("builds the PDF from the current filters and says when it is ready", async ({ page, supa, capturedAt }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();

    const sheet = page.getByTestId("receipt-report-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Receipt report");
    await expect(sheet.getByTestId("receipt-report-status")).toHaveText(`Ready to send: receipt-report-${manilaDay(capturedAt)}.pdf (0.0 MB)`);
    await expect(sheet.getByTestId("receipt-report-download")).toBeEnabled();
    expect(supa.calls("get_receipt_report")).toEqual([{ query: { scope: "all" } }]);
  });

  test("the report asks for the same filters as the list, without paging or search", async ({ page, supa }) => {
    supa.rpc("list_receipts", { fixture: "receipts/list", when: hasScope("personal"), transform: (body) => withReceipts(body, [SHELL]) });
    supa.rpc("get_receipt_report", { fixture: "receipts/report", when: hasScope("personal"), transform: (body) => withReportItems(body, [SHELL]) });

    await page.goto(`${ROUTE}?scope=personal&from=2026-12-01&q=shell`);
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await page.getByTestId("owner-receipts-report").click();

    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
    expect(supa.calls("get_receipt_report")).toEqual([{ query: { scope: "personal", from: "2026-12-01" } }]);
  });

  test("Download PDF saves the report with the summary and every receipt", async ({ page, capturedAt }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();
    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");

    const download = page.waitForEvent("download");

    await page.getByTestId("receipt-report-download").click();

    const saved = await download;

    expect(saved.suggestedFilename()).toBe(`receipt-report-${manilaDay(capturedAt)}.pdf`);

    const pdf = await readFile(await saved.path(), "latin1");

    expect(pdf.startsWith("%PDF")).toBe(true);
    expect(pdf).toContain("Receipt report");
    expect(pdf).toContain("3 receipts | Total");
    expect(pdf).toContain(JOLLIBEE.merchant);
    expect(pdf).toContain(SHELL.merchant);
    expect(pdf).toContain(HARDWARE.merchant);
    expect(pdf).toContain("Fuel");
    expect(pdf).toContain("Uncategorized");
    expect(pdf).toContain("Personal");
  });

  test("a receipt photo that can't be fetched is left out and the PDF still builds", async ({ page, qaGuard }) => {
    const photoPath = filePathOrSkip(SHELL.fileId);

    qaGuard.expect({ kind: "http", status: 404, url: new RegExp(photoPath) });

    await page.route(new RegExp(photoPath), (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: "404", error: "not_found", message: "Object not found" }),
      })
    );

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();

    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
    await expect(page.getByTestId("receipt-report-download")).toBeEnabled();
  });

  test("without the share API there is only Download", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "canShare", { value: undefined, configurable: true });
    });

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();

    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
    await expect(page.getByTestId("receipt-report-share")).toHaveCount(0);
  });

  test.describe("with the share API", () => {
    test("Share hands the PDF to the share sheet", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true });

        Object.defineProperty(Navigator.prototype, "share", {
          value: async (data: ShareData) => {
            window.sharedFiles = (data.files ?? []).map((file) => `${file.name}:${file.type}`);
          },
          configurable: true,
        });
      });

      await page.goto(ROUTE);
      await expect(page.getByTestId("panel-count")).toHaveText("3 records");
      await page.getByTestId("owner-receipts-report").click();
      await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
      await page.getByTestId("receipt-report-share").click();

      await expect
        .poll(() => page.evaluate(() => window.sharedFiles))
        .toEqual([expect.stringMatching(/^receipt-report-\d{4}-\d{2}-\d{2}\.pdf:application\/pdf$/)]);

      await expect(page.getByTestId("toast-message")).toHaveCount(0);
    });

    test("closing the share sheet is not an error", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true });

        Object.defineProperty(Navigator.prototype, "share", {
          value: () => Promise.reject(new DOMException("closed", "AbortError")),
          configurable: true,
        });
      });

      await page.goto(ROUTE);
      await expect(page.getByTestId("panel-count")).toHaveText("3 records");
      await page.getByTestId("owner-receipts-report").click();
      await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
      await page.getByTestId("receipt-report-share").click();

      await expect(page.getByTestId("toast-message")).toHaveCount(0);
    });

    test("a share that fails tells the owner to download instead", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, "canShare", { value: () => true, configurable: true });

        Object.defineProperty(Navigator.prototype, "share", {
          value: () => Promise.reject(new DOMException("blocked", "NotAllowedError")),
          configurable: true,
        });
      });

      await page.goto(ROUTE);
      await expect(page.getByTestId("panel-count")).toHaveText("3 records");
      await page.getByTestId("owner-receipts-report").click();
      await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
      await page.getByTestId("receipt-report-share").click();

      await expect(page.getByTestId("toast-message")).toHaveText("Couldn't share the report. Download it instead.");
    });
  });

  test("a report that fails to load shows the error and closes the sheet", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_receipt_report/ });
    supa.rpc("get_receipt_report", SERVER_ERROR);

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();

    await expect(page.getByTestId("toast-message")).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("receipt-report-sheet")).not.toBeVisible();
  });

  test("reopening builds a fresh report", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-report").click();
    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");
    await page.getByTestId("receipt-report-sheet").getByTestId("bottom-sheet-close").click();
    await expect(page.getByTestId("receipt-report-sheet")).not.toBeVisible();
    await page.getByTestId("owner-receipts-report").click();
    await expect(page.getByTestId("receipt-report-status")).toContainText("Ready to send");

    expect(supa.calls("get_receipt_report")).toHaveLength(2);
  });

  test("the report button is off when the filters match nothing", async ({ page, supa }) => {
    supa.rpc("list_receipts", "receipts/list");

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("0 records");
    await expect(page.getByTestId("owner-receipts-report")).toBeDisabled();
    expect(supa.calls("get_receipt_report")).toEqual([]);
  });
});

declare global {
  interface Window {
    sharedFiles?: string[];
  }
}
