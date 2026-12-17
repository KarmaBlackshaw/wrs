import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { REIMBURSABLE } from "./support.ts";

const ROUTE = "/owner/receipts/tags";

function row(id: string) {
  return `data-table-row-${id}`;
}

test.describe("Owner receipt tags", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_receipt_options", "receipts/options");
  });

  test("lists each tag with its receipt count", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) => ({ ...body, tags: body.tags.map((tag) => ({ ...tag, receiptCount: 7 })) }),
    });

    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-count")).toHaveText("3 records");
    await expect(page.getByTestId(`cell-${REIMBURSABLE}-name`)).toHaveText("Reimbursable");
    await expect(page.getByTestId(`cell-${REIMBURSABLE}-receiptCount`)).toHaveText("7");
    await expect(page.getByTestId("owner-receipt-tags-add")).toHaveText("Add tag");
  });

  test("the Receipts tabs move between the four lists", async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();

    await page.getByTestId("tabs-categories").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/categories$/);

    await page.getByTestId("tabs-businesses").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/businesses$/);

    await page.getByTestId("tabs-tags").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/tags$/);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
  });

  test("no tags shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, tags: [] }) });

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-title")).toHaveText("No tags yet");
    await expect(page.getByTestId("empty-state-description")).toHaveText("Tags let you group receipts across businesses and categories.");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receipt_options/ });
    supa.rpc("list_receipt_options", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_receipt_options", "receipts/options");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
  });

  test("a failed load still shows the error when Retry fails again", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receipt_options/ });
    supa.rpc("list_receipt_options", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);

    await page.getByTestId("data-table-retry").click();

    await expect.poll(() => supa.calls("list_receipt_options").length).toBe(2);
    await expect(page.getByTestId("empty-state-title")).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("data-table-retry")).toBeVisible();
    await expect(page.getByTestId(row(REIMBURSABLE))).toHaveCount(0);
  });

  test("adding needs a name, sends it trimmed, closes the sheet and shows the new tag", async ({ page, supa }) => {
    supa.rpc("create_receipt_tag", "receipts/tag-create");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await page.getByTestId("owner-receipt-tags-add").click();

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add tag");
    await expect(sheet.getByTestId("receipt-name-sheet-save")).toBeDisabled();
    await sheet.getByTestId("receipt-name-sheet-name").fill("   ");
    await expect(sheet.getByTestId("receipt-name-sheet-save")).toBeDisabled();
    await sheet.getByTestId("receipt-name-sheet-name").fill("  [TEST] Urgent  ");

    const created = supa.fixture("create_receipt_tag", "receipts/tag-create");

    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, tags: [...body.tags, created] }) });
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(sheet).not.toBeVisible();
    await expect(page.getByTestId(`cell-${created.id}-name`)).toHaveText("[TEST] Urgent");
    await expect(page.getByTestId("panel-count")).toHaveText("4 records");
    expect(supa.calls("create_receipt_tag")).toEqual([{ body: { name: "[TEST] Urgent" } }]);
  });

  test("pressing Enter in the name field saves too", async ({ page, supa }) => {
    supa.rpc("create_receipt_tag", "receipts/tag-create");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await page.getByTestId("owner-receipt-tags-add").click();
    await page.getByTestId("receipt-name-sheet-name").fill("[TEST] Urgent");
    await page.getByTestId("receipt-name-sheet-name").press("Enter");

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    expect(supa.calls("create_receipt_tag")).toHaveLength(1);
  });

  test("a name already used shows the error in the sheet, keeps the name, and a new name clears it", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_receipt_tag/ });
    supa.rpc("create_receipt_tag", "receipts/tag-duplicate");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await page.getByTestId("owner-receipt-tags-add").click();

    const sheet = page.getByTestId("receipt-name-sheet");

    await sheet.getByTestId("receipt-name-sheet-name").fill("Reimbursable");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(sheet.getByTestId("field-error")).toHaveText("A tag with this name already exists.");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("Reimbursable");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);

    supa.rpc("create_receipt_tag", "receipts/tag-create");
    await sheet.getByTestId("receipt-name-sheet-name").fill("[TEST] Urgent");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(sheet).not.toBeVisible();
  });

  test("a name that is too long shows the server's validation message", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/create_receipt_tag/ });
    supa.rpc("create_receipt_tag", "receipts/tag-too-long");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await page.getByTestId("owner-receipt-tags-add").click();
    await page.getByTestId("receipt-name-sheet-name").fill("x".repeat(51));
    await page.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("receipt-name-sheet").getByTestId("field-error")).toHaveText("Some fields are invalid.");
    expect(supa.calls("create_receipt_tag")).toEqual([{ body: { name: "x".repeat(51) } }]);
  });

  test("renaming opens with the current name, sends the new one and shows it", async ({ page, supa }) => {
    supa.rpc("update_receipt_tag", "receipts/tag-rename");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await runRowAction(page.getByTestId(row(REIMBURSABLE)), "rename");

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Rename tag");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("Reimbursable");

    const renamed = supa.fixture("update_receipt_tag", "receipts/tag-rename");

    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, tags: [renamed] }) });
    await sheet.getByTestId("receipt-name-sheet-name").fill("Refundable");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${REIMBURSABLE}-name`)).toHaveText("Refundable");
    expect(supa.calls("update_receipt_tag")).toEqual([{ id: REIMBURSABLE, body: { name: "Refundable" } }]);
  });

  test("closing the sheet changes nothing and Add tag afterwards opens blank", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await runRowAction(page.getByTestId(row(REIMBURSABLE)), "rename");

    const sheet = page.getByTestId("receipt-name-sheet");

    await sheet.getByTestId("receipt-name-sheet-name").fill("Changed");
    await sheet.getByTestId("bottom-sheet-close").click();
    await expect(sheet).not.toBeVisible();
    await page.getByTestId("owner-receipt-tags-add").click();

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add tag");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("");
    expect(supa.calls("update_receipt_tag")).toEqual([]);
    expect(supa.calls("create_receipt_tag")).toEqual([]);
  });

  test("deleting asks first, cancel changes nothing, confirm removes it", async ({ page, supa }) => {
    supa.rpc("delete_receipt_tag", "receipts/tag-delete");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await runRowAction(page.getByTestId(row(REIMBURSABLE)), "delete");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Reimbursable. It will be removed from every receipt that uses it.");

    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    expect(supa.calls("delete_receipt_tag")).toEqual([]);

    await runRowAction(page.getByTestId(row(REIMBURSABLE)), "delete");
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, tags: [] }) });
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Deleted");
    await expect(page.getByTestId("empty-state-title")).toHaveText("No tags yet");
    expect(supa.calls("delete_receipt_tag")).toEqual([{ id: REIMBURSABLE }]);
  });

  test("deleting a tag that is already gone shows the server's message and no success toast", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/delete_receipt_tag/ });
    supa.rpc("delete_receipt_tag", "receipts/tag-delete-missing");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    await runRowAction(page.getByTestId(row(REIMBURSABLE)), "delete");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Tag not found.");
    await expect(page.getByTestId("toast-message")).toHaveCount(1);
    await expect(page.getByTestId(row(REIMBURSABLE))).toBeVisible();
    expect(supa.calls("list_receipt_options")).toHaveLength(1);
  });
});
