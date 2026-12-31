import type { TReceiptListQuery } from "@wrs/contract/receipt";

import { filePathOrSkip } from "../../support/backend.ts";
import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import {
  FUEL,
  HARDWARE,
  JOLLIBEE,
  MAIN_STATION,
  MEALS,
  mockReceiptStorage,
  NEEDS_REVIEW,
  RECEIPTS,
  SHELL,
  serveReceiptPhotos,
  withReceipts,
} from "./support.ts";

const ROUTE = "/owner/receipts";

function hasScope(scope: string) {
  return ({ query }: { query: TReceiptListQuery }) => query.scope === scope;
}

function row(id: string) {
  return `data-table-row-${id}`;
}

test.describe("Owner receipts list", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    await page.clock.setFixedTime(capturedAt);
    supa.rpc("list_receipt_options", "receipts/options");
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
  });

  test("lists each receipt with merchant, date, business, category, tags and total", async ({ page, supa }) => {
    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-title")).toHaveText("Receipts");
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");

    const jollibee = page.getByTestId(row(JOLLIBEE.id));

    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-merchant`)).toHaveText("Jollibee Taytay");
    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-date`)).toHaveText("10 Dec 2026");
    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-belongsTo`)).toHaveText("Main refilling station");
    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-category`)).toHaveText("Meals › Lunch");
    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-tags`)).toHaveText("Reimbursable");
    await expect(jollibee.getByTestId(`cell-${JOLLIBEE.id}-total`)).toHaveText("₱450.00");

    await expect(page.getByTestId(`cell-${SHELL.id}-belongsTo`)).toHaveText("Personal");
    await expect(page.getByTestId(`cell-${SHELL.id}-category`)).toHaveText("Transport › Fuel");
    await expect(page.getByTestId(`cell-${SHELL.id}-tags`)).toHaveText("");
    await expect(page.getByTestId(`cell-${HARDWARE.id}-category`)).toHaveText("Uncategorized");
    await expect(page.getByTestId(`cell-${HARDWARE.id}-tags`)).toHaveText("Needs reviewTax deductible");

    await expect(page.getByTestId("owner-receipts-total")).toHaveText("Total ₱1,735.00");
    await expect(page.getByTestId("owner-receipts-tax")).toHaveText("Tax ₱176.78");
    await expect(page.getByTestId("pagination-summary")).toHaveCount(0);
    expect(supa.calls("list_receipts")).toEqual([{ query: { scope: "all", page: 1, pageSize: 20 } }]);
  });

  test("no receipts shows the empty state with the report button off", async ({ page, supa }) => {
    supa.rpc("list_receipts", "receipts/list");

    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-count")).toHaveText("0 records");
    await expect(page.getByTestId("empty-state-title")).toHaveText("No receipts match");
    await expect(page.getByTestId("empty-state-description")).toHaveText("Scan a receipt or change the filters.");
    await expect(page.getByTestId("owner-receipts-report")).toBeDisabled();
    await expect(page.getByTestId("owner-receipts-total")).toHaveText("Total ₱0.00");
    await expect(page.getByTestId("owner-receipts-tax")).toHaveText("Tax ₱0.00");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receipts/ });
    supa.rpc("list_receipts", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
  });

  test("searching asks for that text and clearing it asks for everything again", async ({ page, supa }) => {
    supa.rpc("list_receipts", {
      fixture: "receipts/list",
      when: ({ query }: { query: TReceiptListQuery }) => query.q === "Jolli",
      transform: (body) => withReceipts(body, [JOLLIBEE]),
    });

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-search").fill("Jolli");

    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(row(SHELL.id))).toHaveCount(0);
    expect(supa.calls("list_receipts").at(-1)).toEqual({ query: { q: "Jolli", scope: "all", page: 1, pageSize: 20 } });

    await page.getByTestId("owner-receipts-search").fill("");

    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    expect(supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "all", page: 1, pageSize: 20 } });
  });

  test("scope Personal asks for personal receipts and hides the business filter, Business shows it again", async ({ page, supa }) => {
    supa.rpc("list_receipts", { fixture: "receipts/list", when: hasScope("personal"), transform: (body) => withReceipts(body, [SHELL]) });
    supa.rpc("list_receipts", { fixture: "receipts/list", when: hasScope("business"), transform: (body) => withReceipts(body, [JOLLIBEE, HARDWARE]) });

    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await expect(page.getByTestId("owner-receipts-filter-business")).toBeVisible();

    await page.getByTestId("owner-receipts-filter-scope").getByTestId("segmented-control-personal").click();

    await expect(page).toHaveURL(/scope=personal/);
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(row(SHELL.id))).toBeVisible();
    await expect(page.getByTestId("owner-receipts-filter-business")).toHaveCount(0);

    await page.getByTestId("owner-receipts-filter-scope").getByTestId("segmented-control-business").click();

    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
    await expect(page.getByTestId("owner-receipts-filter-business")).toBeVisible();
    expect(supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "business", page: 1, pageSize: 20 } });
  });

  test("choosing a business filters by it and switching to Personal drops it", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await page.getByTestId("owner-receipts-filter-business").click();
    await page.getByTestId(`select-option-${MAIN_STATION}`).filter({ visible: true }).click();

    await expect(page).toHaveURL(new RegExp(`businessId=${MAIN_STATION}`));
    await expect.poll(() => supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "all", businessId: MAIN_STATION, page: 1, pageSize: 20 } });

    await page.getByTestId("owner-receipts-filter-scope").getByTestId("segmented-control-personal").click();

    await expect(page).not.toHaveURL(/businessId=/);
    await expect.poll(() => supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "personal", page: 1, pageSize: 20 } });
  });

  test("category, tag and date filters are sent together", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");

    await page.getByTestId("owner-receipts-filter-category").click();
    await page.getByTestId(`select-option-${MEALS}`).filter({ visible: true }).click();
    await page.getByTestId("owner-receipts-filter-tag").click();
    await page.getByTestId(`select-option-${NEEDS_REVIEW}`).filter({ visible: true }).click();
    await page.getByTestId("owner-receipts-filter-from").fill("2026-12-01");
    await page.getByTestId("owner-receipts-filter-to").fill("2026-12-10");

    await expect
      .poll(() => supa.calls("list_receipts").at(-1))
      .toEqual({ query: { scope: "all", categoryId: MEALS, tagId: NEEDS_REVIEW, from: "2026-12-01", to: "2026-12-10", page: 1, pageSize: 20 } });

    await page.getByTestId("owner-receipts-filter-category").click();
    await page.getByTestId("select-option-").filter({ visible: true }).click();

    await expect
      .poll(() => supa.calls("list_receipts").at(-1))
      .toEqual({ query: { scope: "all", tagId: NEEDS_REVIEW, from: "2026-12-01", to: "2026-12-10", page: 1, pageSize: 20 } });
  });

  test("more than one page shows the range and Next asks for page 2", async ({ page, supa }) => {
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body, RECEIPTS, 45) });

    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-count")).toHaveText("45 records");
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 45");
    await expect(page.getByTestId("pagination-prev")).toBeDisabled();

    await page.getByTestId("pagination-next").click();

    await expect(page.getByTestId("pagination-summary")).toHaveText("21–40 of 45");
    await expect.poll(() => supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "all", page: 2, pageSize: 20 } });

    await page.getByTestId("pagination-prev").click();

    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 45");
  });

  test("a filter change goes back to page 1", async ({ page, supa }) => {
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body, RECEIPTS, 45) });

    await page.goto(ROUTE);
    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 45");
    await page.getByTestId("pagination-next").click();
    await expect(page.getByTestId("pagination-summary")).toHaveText("21–40 of 45");
    await page.getByTestId("owner-receipts-filter-category").click();
    await page.getByTestId(`select-option-${FUEL}`).filter({ visible: true }).click();

    await expect(page.getByTestId("pagination-summary")).toHaveText("1–20 of 45");
    await expect.poll(() => supa.calls("list_receipts").at(-1)).toEqual({ query: { scope: "all", categoryId: FUEL, page: 1, pageSize: 20 } });
  });

  test("Photo opens the receipt photo in a new tab", async ({ page, supa }) => {
    serveReceiptPhotos(supa);

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();

    const popup = page.waitForEvent("popup");
    const photoPath = filePathOrSkip(JOLLIBEE.fileId);
    const download = page.waitForRequest((request) => request.url().includes(photoPath));

    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "photo");

    await download;
    await expect((await popup).url()).toMatch(/^blob:|^about:blank/);
  });

  test("a photo that can't be fetched shows an error toast", async ({ page, qaGuard }) => {
    const photoPath = filePathOrSkip(JOLLIBEE.fileId);

    qaGuard.expect({ kind: "http", status: 404, url: new RegExp(photoPath) });

    await page.route(new RegExp(photoPath), (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: "404", error: "not_found", message: "Object not found" }),
      })
    );

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "photo");

    await expect(page.getByTestId("toast-message")).toHaveText("Not found.");
  });

  test("deleting asks first, cancel changes nothing", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "delete");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Jollibee Taytay, ₱450.00 on 10 Dec 2026");

    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    expect(supa.calls("delete_receipt")).toEqual([]);
    expect(supa.calls("list_receipts")).toHaveLength(1);
  });

  test("confirming a delete removes the receipt and its photo and reloads the list", async ({ page, supa }) => {
    const storage = await mockReceiptStorage(page);

    supa.rpc("delete_receipt", { status: 200, body: { fileId: JOLLIBEE.fileId } });

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "delete");
    supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body, [SHELL, HARDWARE]) });
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt deleted");
    await expect(page.getByTestId(row(JOLLIBEE.id))).toHaveCount(0);
    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
    expect(supa.calls("delete_receipt")).toEqual([{ id: JOLLIBEE.id }]);
    expect(storage.removals).toEqual([[JOLLIBEE.fileId]]);
    expect(supa.calls("list_receipts")).toHaveLength(2);
    expect(supa.calls("list_receipt_options")).toHaveLength(2);
  });

  test("a delete that keeps the photo file does not remove it from storage", async ({ page, supa }) => {
    const storage = await mockReceiptStorage(page);

    supa.rpc("delete_receipt", { status: 200, body: { fileId: null } });

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "delete");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt deleted");
    expect(storage.removals).toEqual([]);
  });

  test("a delete the server rejects shows its message and no success toast", async ({ page, supa, qaGuard }) => {
    const storage = await mockReceiptStorage(page);

    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/delete_receipt/ });
    supa.rpc("delete_receipt", "receipts/delete-missing");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(JOLLIBEE.id))).toBeVisible();
    await runRowAction(page.getByTestId(row(JOLLIBEE.id)), "delete");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Receipt not found.");
    await expect(page.getByTestId("toast-message")).toHaveCount(1);
    expect(storage.removals).toEqual([]);
  });

  test("at 375px wide the receipts show as cards without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(ROUTE);

    await expect(page.getByTestId(`data-table-row-${JOLLIBEE.id}`)).toContainText("Jollibee Taytay");
    await expect(page.getByTestId(`data-table-row-${JOLLIBEE.id}`)).toContainText("₱450.00");

    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

    expect(hasOverflow).toBe(false);
  });
});
