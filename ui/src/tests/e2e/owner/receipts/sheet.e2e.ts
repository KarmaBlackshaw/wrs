import type { Page } from "@playwright/test";

import { filePathOrSkip } from "../../support/backend.ts";
import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import {
  echoCreatedFile,
  FUEL,
  JOLLIBEE,
  LUNCH,
  MAIN_STATION,
  mockReceiptScan,
  mockReceiptStorage,
  NEEDS_REVIEW,
  REIMBURSABLE,
  serveReceiptPhotos,
  SHELL,
  TAX_DEDUCTIBLE,
  TINY_PNG,
  withReceipts,
} from "./support.ts";

const ROUTE = "/owner/receipts";
const SCAN_UNAVAILABLE_HINT = "Receipt scanning isn't set up. Fill in the details yourself.";

function manilaDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

function row(id: string) {
  return `data-table-row-${id}`;
}

async function openAdd(page: Page) {
  await page.getByTestId("owner-receipts-scan").click();
  await expect(page.getByTestId("receipt-sheet").getByTestId("bottom-sheet-title")).toHaveText("Scan receipt");
}

async function attachPhoto(page: Page) {
  await page.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });
  await expect(page.getByTestId("receipt-sheet-scan-status")).toBeVisible();
}

async function pick(page: Page, trigger: string, value: string) {
  await page.getByTestId(trigger).click();
  await page.getByTestId(`select-option-${value}`).filter({ visible: true }).click();
}

function mockReads(supa: TSupabaseMock) {
  supa.rpc("list_receipt_options", "receipts/options");
  supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
}

test.describe("Owner receipt sheet: add by manual entry", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    mockReads(supa);
    echoCreatedFile(supa);
  });

  test("opens empty with today's date, Business selected and Save off until a photo is attached", async ({ page, capturedAt }) => {
    await page.goto(ROUTE);
    await openAdd(page);

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("file-input-control")).toBeVisible();
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("");
    await expect(sheet.getByTestId("receipt-sheet-date")).toHaveValue(manilaDay(capturedAt));
    await expect(sheet.getByTestId("receipt-sheet-total")).toHaveValue("");
    await expect(sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-business")).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByTestId("receipt-sheet-business")).toBeVisible();
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeDisabled();
    await expect(sheet.getByTestId("receipt-sheet-scan-status")).toHaveCount(0);
  });

  test("attaching a photo uploads it, shows the preview and the hint that scanning is unavailable", async ({ page, supa, qaGuard }) => {
    const storage = await mockReceiptStorage(page);
    const scans = await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    await expect(page.getByTestId("receipt-sheet-scan-status")).toHaveText(SCAN_UNAVAILABLE_HINT);
    await expect(page.getByTestId("receipt-sheet-preview")).toBeVisible();
    await expect(page.getByTestId("receipt-sheet").getByText("Attached: receipt.png")).toBeVisible();
    expect(storage.uploads).toHaveLength(1);
    expect(supa.calls("create_file")).toEqual([{ body: { id: storage.uploads[0], originalName: "receipt.png" } }]);
    expect(scans).toEqual([{ fileId: storage.uploads[0] }]);
  });

  test("an unreadable photo says so and leaves the fields for manual entry", async ({ page, qaGuard }) => {
    await mockReceiptStorage(page);
    await mockReceiptScan(page, { status: 422, body: { code: "receipt.unreadable", message: "Couldn't read this receipt.", details: null, hint: null } });

    qaGuard.expect({ kind: "http", status: 422, url: /\/functions\/v1\/scan-receipt/ });

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    await expect(page.getByTestId("receipt-sheet-scan-status")).toHaveText("Couldn't read this receipt. Fill in the details yourself.");
    await expect(page.getByTestId("receipt-sheet-merchant")).toHaveValue("");
    await expect(page.getByTestId("receipt-sheet-total")).toHaveValue("");
  });

  test("saves a business receipt with category, tags, tax and note", async ({ page, supa, capturedAt, qaGuard }) => {
    const storage = await mockReceiptStorage(page);

    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });

    supa.rpc("create_receipt", { status: 200, body: JOLLIBEE });

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-merchant").fill("  Jollibee Taytay  ");
    await sheet.getByTestId("receipt-sheet-total").fill("450");
    await sheet.getByTestId("receipt-sheet-tax").fill("48.21");
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeDisabled();
    await pick(page, "receipt-sheet-business", MAIN_STATION);
    await pick(page, "receipt-sheet-category", LUNCH);
    await sheet.getByTestId(`checkbox-group-option-${REIMBURSABLE}`).click();
    await sheet.getByTestId(`checkbox-group-option-${TAX_DEDUCTIBLE}`).click();
    await sheet.getByTestId("receipt-sheet-note").fill("  Crew lunch  ");
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeEnabled();
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt saved");
    await expect(sheet).not.toBeVisible();

    expect(supa.calls("create_receipt")).toEqual([
      {
        body: {
          fileId: storage.uploads[0],
          businessId: MAIN_STATION,
          categoryId: LUNCH,
          merchant: "Jollibee Taytay",
          date: manilaDay(capturedAt),
          total: 45000,
          tax: 4821,
          note: "Crew lunch",
          tagIds: [REIMBURSABLE, TAX_DEDUCTIBLE],
        },
      },
    ]);

    expect(supa.calls("list_receipts")).toHaveLength(2);
    expect(supa.calls("list_receipt_options")).toHaveLength(2);
  });

  test("a personal receipt hides the business and is saved without one, tax and note default", async ({ page, supa, capturedAt, qaGuard }) => {
    const storage = await mockReceiptStorage(page);

    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });

    supa.rpc("create_receipt", { status: 200, body: SHELL });

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
    await expect(sheet.getByTestId("receipt-sheet-business")).toHaveCount(0);
    await sheet.getByTestId("receipt-sheet-merchant").fill("Shell Ortigas");
    await sheet.getByTestId("receipt-sheet-total").fill("1200");
    await sheet.getByTestId("receipt-sheet-date").fill("2026-12-09");
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt saved");

    expect(supa.calls("create_receipt")).toEqual([
      {
        body: {
          fileId: storage.uploads[0],
          businessId: null,
          categoryId: null,
          merchant: "Shell Ortigas",
          date: "2026-12-09",
          total: 120000,
          tax: 0,
          note: null,
          tagIds: [],
        },
      },
    ]);

    expect(manilaDay(capturedAt)).not.toBe("2026-12-09");
  });

  test("Save stays off for a blank merchant, a zero total, tax above the total or no business", async ({ page, qaGuard }) => {
    await mockReceiptStorage(page);
    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");
    const save = sheet.getByTestId("receipt-sheet-save");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
    await sheet.getByTestId("receipt-sheet-total").fill("100");
    await expect(save).toBeDisabled();

    await sheet.getByTestId("receipt-sheet-merchant").fill("   ");
    await expect(save).toBeDisabled();

    await sheet.getByTestId("receipt-sheet-merchant").fill("Corner store");
    await expect(save).toBeEnabled();

    await sheet.getByTestId("receipt-sheet-total").fill("0");
    await expect(save).toBeDisabled();

    await sheet.getByTestId("receipt-sheet-total").fill("100");
    await sheet.getByTestId("receipt-sheet-tax").fill("100.01");
    await expect(save).toBeDisabled();

    await sheet.getByTestId("receipt-sheet-tax").fill("100");
    await expect(save).toBeEnabled();

    await sheet.getByTestId("receipt-sheet-date").fill("");
    await expect(save).toBeDisabled();

    await sheet.getByTestId("receipt-sheet-date").fill("2026-12-09");
    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-business").click();
    await expect(save).toBeDisabled();
  });

  test("with no businesses yet it opens on Personal and points to Businesses", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, businesses: [] }) });

    await page.goto(ROUTE);
    await openAdd(page);

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal")).toHaveAttribute("aria-checked", "true");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-business").click();

    await expect(sheet.getByText("Add a business under Receipts, Businesses first, or pick Personal.")).toBeVisible();
  });

  test("a photo that fails to register shows the error and keeps Save off", async ({ page, supa, qaGuard }) => {
    await mockReceiptStorage(page);

    const scans = await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/create_file/ });

    supa.rpc("create_file", "receipts/file-create-missing-object");

    await page.goto(ROUTE);
    await openAdd(page);
    await page.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });

    await expect(page.getByTestId("toast-message")).toHaveText("Not found.");
    await page.getByTestId("receipt-sheet-merchant").fill("Corner store");
    await page.getByTestId("receipt-sheet-total").fill("100");
    await page.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
    await expect(page.getByTestId("receipt-sheet-save")).toBeDisabled();
    expect(scans).toEqual([]);
  });

  test("a rejected save shows the reason, keeps the form, and a later save clears it", async ({ page, supa, qaGuard }) => {
    await mockReceiptStorage(page);
    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_receipt/ });

    supa.rpc("create_receipt", "receipts/create-photo-missing");

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
    await sheet.getByTestId("receipt-sheet-merchant").fill("Corner store");
    await sheet.getByTestId("receipt-sheet-total").fill("100");
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(sheet.getByTestId("bottom-sheet-footer")).toContainText("The receipt photo was not found.");
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Corner store");
    await expect(sheet.getByTestId("receipt-sheet-total")).toHaveValue("100");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);

    supa.rpc("create_receipt", { status: 200, body: SHELL });
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt saved");
    await expect(sheet).not.toBeVisible();
    expect(supa.calls("create_receipt")).toHaveLength(2);
  });

  test("closing the sheet saves nothing and reopening starts blank", async ({ page, supa, qaGuard }) => {
    await mockReceiptStorage(page);
    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-merchant").fill("Corner store");
    await sheet.getByTestId("bottom-sheet-close").click();

    await expect(sheet).not.toBeVisible();
    await openAdd(page);

    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("");
    await expect(sheet.getByTestId("receipt-sheet-scan-status")).toHaveCount(0);
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeDisabled();
    expect(supa.calls("create_receipt")).toEqual([]);
  });

  test("reopening after a rejected save shows no old error", async ({ page, supa, qaGuard }) => {
    await mockReceiptStorage(page);
    await mockReceiptScan(page);

    qaGuard.expect({ kind: "http", status: 503, url: /\/functions\/v1\/scan-receipt/ });
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_receipt/ });

    supa.rpc("create_receipt", "receipts/create-photo-missing");

    await page.goto(ROUTE);
    await openAdd(page);
    await attachPhoto(page);

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
    await sheet.getByTestId("receipt-sheet-merchant").fill("Corner store");
    await sheet.getByTestId("receipt-sheet-total").fill("100");
    await sheet.getByTestId("receipt-sheet-save").click();
    await expect(sheet.getByTestId("bottom-sheet-footer")).toContainText("The receipt photo was not found.");
    await sheet.getByTestId("bottom-sheet-close").click();
    await openAdd(page);

    await expect(sheet.getByTestId("bottom-sheet-footer")).not.toContainText("The receipt photo was not found.");
  });
});

test.describe("Owner receipt sheet: edit", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    mockReads(supa);
    serveReceiptPhotos(supa);
  });

  test("opens with the receipt's values, its photo and no photo picker", async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Edit receipt");
    await expect(sheet.getByTestId("file-input-control")).toHaveCount(0);
    await expect(sheet.getByTestId("receipt-sheet-preview")).toBeVisible();
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Jollibee Taytay");
    await expect(sheet.getByTestId("receipt-sheet-date")).toHaveValue("2026-12-10");
    await expect(sheet.getByTestId("receipt-sheet-total")).toHaveValue("450");
    await expect(sheet.getByTestId("receipt-sheet-tax")).toHaveValue("48.21");
    await expect(sheet.getByTestId("receipt-sheet-note")).toHaveValue("Crew lunch");
    await expect(sheet.getByTestId("receipt-sheet-business")).toContainText("Main refilling station");
    await expect(sheet.getByTestId("receipt-sheet-category")).toContainText("Meals › Lunch");
    await expect(sheet.getByTestId(`checkbox-group-option-${REIMBURSABLE}`).getByTestId("checkbox-input")).toBeChecked();
    await expect(sheet.getByTestId(`checkbox-group-option-${NEEDS_REVIEW}`).getByTestId("checkbox-input")).not.toBeChecked();
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeEnabled();
  });

  test("saving sends the changes for that receipt and reloads the list", async ({ page, supa }) => {
    supa.rpc("update_receipt", { status: 200, body: JOLLIBEE });

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Jollibee Taytay");
    await sheet.getByTestId("receipt-sheet-merchant").fill("Jollibee Taytay Branch 2");
    await sheet.getByTestId("receipt-sheet-total").fill("500");
    await sheet.getByTestId(`checkbox-group-option-${REIMBURSABLE}`).click();
    await sheet.getByTestId(`checkbox-group-option-${NEEDS_REVIEW}`).click();
    await sheet.getByTestId("receipt-sheet-note").fill("");
    await pick(page, "receipt-sheet-category", FUEL);
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt saved");
    await expect(sheet).not.toBeVisible();

    expect(supa.calls("update_receipt")).toEqual([
      {
        id: JOLLIBEE.id,
        body: {
          businessId: MAIN_STATION,
          categoryId: FUEL,
          merchant: "Jollibee Taytay Branch 2",
          date: "2026-12-10",
          total: 50000,
          tax: 4821,
          note: null,
          tagIds: [NEEDS_REVIEW],
        },
      },
    ]);

    expect(supa.calls("create_receipt")).toEqual([]);
    expect(supa.calls("list_receipts")).toHaveLength(2);
  });

  test("a personal receipt opens on Personal and needs a business before it can move to Business", async ({ page, supa }) => {
    supa.rpc("update_receipt", { status: 200, body: SHELL });

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(SHELL.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(SHELL.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal")).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByTestId("receipt-sheet-business")).toHaveCount(0);
    await expect(sheet.getByTestId("receipt-sheet-note")).toHaveValue("");

    await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-business").click();

    await expect(sheet.getByTestId("receipt-sheet-business")).toContainText("Choose a business");
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeDisabled();

    await pick(page, "receipt-sheet-business", MAIN_STATION);
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt saved");

    expect(supa.calls("update_receipt")).toEqual([
      {
        id: SHELL.id,
        body: { businessId: MAIN_STATION, categoryId: FUEL, merchant: "Shell Ortigas", date: "2026-12-09", total: 120000, tax: 12857, note: null, tagIds: [] },
      },
    ]);
  });

  test("a receipt the server no longer has shows the error and keeps the sheet open", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/update_receipt/ });
    supa.rpc("update_receipt", "receipts/update-missing");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Jollibee Taytay");
    await sheet.getByTestId("receipt-sheet-save").click();

    await expect(sheet.getByTestId("bottom-sheet-footer")).toContainText("Receipt not found.");
    await expect(page.getByTestId("toast-message")).toHaveText("Receipt not found.");
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Jollibee Taytay");
  });

  test("a photo that can't be fetched leaves the sheet editable without a preview", async ({ page, qaGuard }) => {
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
    await expect(page.getByTestId(row(SHELL.id))).toBeVisible();
    const missing = page.waitForResponse((response) => response.url().includes(photoPath));

    await runRowAction(page.getByTestId(row(SHELL.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    expect((await missing).status()).toBe(404);
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("Shell Ortigas");
    await expect(sheet.getByTestId("receipt-sheet-preview")).toHaveCount(0);
    await expect(sheet.getByTestId("receipt-sheet-save")).toBeEnabled();
  });

  test("closing the edit sheet changes nothing, and Scan receipt afterwards opens a blank add form", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "edit");

    const sheet = page.getByTestId("receipt-sheet");

    await sheet.getByTestId("receipt-sheet-merchant").fill("Changed");
    await sheet.getByTestId("bottom-sheet-close").click();
    await expect(sheet).not.toBeVisible();
    await openAdd(page);

    await expect(sheet.getByTestId("file-input-control")).toBeVisible();
    await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("");
    expect(supa.calls("update_receipt")).toEqual([]);
  });
});
