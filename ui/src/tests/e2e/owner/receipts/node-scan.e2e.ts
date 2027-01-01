import type { Page } from "@playwright/test";

import { IS_NODE, scanPath } from "../../support/backend.ts";
import { expect, test } from "../../support/test.ts";
import { echoCreatedFile, mockReceiptScan, mockReceiptStorage, TINY_PNG, withReceipts } from "./support.ts";

const SCAN = { merchant: "Corner Store", date: "2026-12-05", total: 45075, tax: 4829 };

const LATE_MS = 16_000;

async function pickPhoto(page: Page) {
  await page.goto("/owner/receipts");
  await page.getByTestId("owner-receipts-scan").click();
  await page.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });
}

async function expectFilled(page: Page) {
  await expect(page.getByTestId("receipt-sheet-merchant")).toHaveValue(SCAN.merchant);
  await expect(page.getByTestId("receipt-sheet-date")).toHaveValue(SCAN.date);
  await expect(page.getByTestId("receipt-sheet-total")).toHaveValue("450.75");
  await expect(page.getByTestId("receipt-sheet-tax")).toHaveValue("48.29");
}

test.skip(!IS_NODE, "These checks cover the Node server transport");

test.describe("Node receipt scan", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_receipt_options", "receipts/options");
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
    echoCreatedFile(supa);
  });

  test("picking a photo sends its id and the workspace", async ({ page, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    const storage = await mockReceiptStorage(page);
    const scans = await mockReceiptScan(page, { status: 200, body: SCAN });
    const scanRequest = page.waitForRequest(`**${scanPath()}`);

    await pickPhoto(page);

    const request = await scanRequest;

    expect(request.headers()["x-workspace"]).toBe("owner");
    await expectFilled(page);
    expect(scans).toEqual([{ fileId: storage.uploads[0] }]);
  });

  test("an answer after more than 15 seconds still fills the fields", async ({ page, capturedAt }) => {
    let answer = () => {};

    const gate = new Promise<void>((resolve) => {
      answer = resolve;
    });

    await page.clock.install({ time: capturedAt });

    // The Playwright clock cannot move the native timer behind AbortSignal.timeout.
    await page.addInitScript(() => {
      AbortSignal.timeout = (ms) => {
        const controller = new AbortController();

        setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);

        return controller.signal;
      };
    });

    await mockReceiptStorage(page);

    await page.route(`**${scanPath()}`, async (route) => {
      await gate;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SCAN) });
    });

    const scanRequest = page.waitForRequest(`**${scanPath()}`);

    await pickPhoto(page);
    await scanRequest;
    await page.clock.fastForward(LATE_MS);
    answer();

    await expectFilled(page);
  });
});
