import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { MAIN_STATION } from "./support.ts";

const ROUTE = "/owner/receipts/businesses";

function row(id: string) {
  return `data-table-row-${id}`;
}

test.describe("Owner receipt businesses", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_receipt_options", "receipts/options");
  });

  test("lists each business with its receipt count", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) => ({ ...body, businesses: body.businesses.map((business) => ({ ...business, receiptCount: 7 })) }),
    });

    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(`cell-${MAIN_STATION}-name`)).toHaveText("Main refilling station");
    await expect(page.getByTestId(`cell-${MAIN_STATION}-receiptCount`)).toHaveText("7");
    await expect(page.getByTestId("owner-receipt-businesses-add")).toHaveText("Add business");
  });

  test("the Receipts tabs move between the four lists", async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();

    await page.getByTestId("tabs-categories").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/categories$/);

    await page.getByTestId("tabs-tags").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/tags$/);

    await page.getByTestId("tabs-businesses").click();
    await expect(page).toHaveURL(/\/owner\/receipts\/businesses$/);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
  });

  test("no businesses shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, businesses: [] }) });

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-title")).toHaveText("No businesses yet");
    await expect(page.getByTestId("empty-state-description")).toHaveText("Add the businesses you spend for. Receipts without one count as personal.");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receipt_options/ });
    supa.rpc("list_receipt_options", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_receipt_options", "receipts/options");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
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
    await expect(page.getByTestId(row(MAIN_STATION))).toHaveCount(0);
  });

  test("adding needs a name, sends it trimmed, closes the sheet and shows the new business", async ({ page, supa }) => {
    supa.rpc("create_receipt_business", "receipts/business-create");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await page.getByTestId("owner-receipt-businesses-add").click();

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add business");
    await expect(sheet.getByTestId("receipt-name-sheet-save")).toBeDisabled();
    await sheet.getByTestId("receipt-name-sheet-name").fill("   ");
    await expect(sheet.getByTestId("receipt-name-sheet-save")).toBeDisabled();
    await sheet.getByTestId("receipt-name-sheet-name").fill("  [TEST] Spare parts  ");

    const created = supa.fixture("create_receipt_business", "receipts/business-create");

    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, businesses: [...body.businesses, created] }) });
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(sheet).not.toBeVisible();
    await expect(page.getByTestId(`cell-${created.id}-name`)).toHaveText("[TEST] Spare parts");
    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
    expect(supa.calls("create_receipt_business")).toEqual([{ body: { name: "[TEST] Spare parts" } }]);
  });

  test("pressing Enter in the name field saves too", async ({ page, supa }) => {
    supa.rpc("create_receipt_business", "receipts/business-create");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await page.getByTestId("owner-receipt-businesses-add").click();
    await page.getByTestId("receipt-name-sheet-name").fill("[TEST] Spare parts");
    await page.getByTestId("receipt-name-sheet-name").press("Enter");

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    expect(supa.calls("create_receipt_business")).toHaveLength(1);
  });

  test("a name already used shows the error in the sheet, keeps the name, and a new name clears it", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_receipt_business/ });
    supa.rpc("create_receipt_business", "receipts/business-duplicate");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await page.getByTestId("owner-receipt-businesses-add").click();

    const sheet = page.getByTestId("receipt-name-sheet");

    await sheet.getByTestId("receipt-name-sheet-name").fill("Main refilling station");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(sheet.getByTestId("field-error")).toHaveText("A business with this name already exists.");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("Main refilling station");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);

    supa.rpc("create_receipt_business", "receipts/business-create");
    await sheet.getByTestId("receipt-name-sheet-name").fill("[TEST] Spare parts");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(sheet).not.toBeVisible();
  });

  test("a name that is too long shows the server's validation message", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/create_receipt_business/ });
    supa.rpc("create_receipt_business", "receipts/business-too-long");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await page.getByTestId("owner-receipt-businesses-add").click();
    await page.getByTestId("receipt-name-sheet-name").fill("x".repeat(101));
    await page.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("receipt-name-sheet").getByTestId("field-error")).toHaveText("Some fields are invalid.");
    expect(supa.calls("create_receipt_business")).toEqual([{ body: { name: "x".repeat(101) } }]);
  });

  test("renaming opens with the current name, sends the new one and shows it", async ({ page, supa }) => {
    supa.rpc("update_receipt_business", "receipts/business-rename");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await runRowAction(page.getByTestId(row(MAIN_STATION)), "rename");

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Rename business");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("Main refilling station");

    const renamed = supa.fixture("update_receipt_business", "receipts/business-rename");

    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, businesses: [renamed] }) });
    await sheet.getByTestId("receipt-name-sheet-name").fill("Main station");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${MAIN_STATION}-name`)).toHaveText("Main station");
    expect(supa.calls("update_receipt_business")).toEqual([{ id: MAIN_STATION, body: { name: "Main station" } }]);
  });

  test("closing the sheet changes nothing and Add business afterwards opens blank", async ({ page, supa }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await runRowAction(page.getByTestId(row(MAIN_STATION)), "rename");

    const sheet = page.getByTestId("receipt-name-sheet");

    await sheet.getByTestId("receipt-name-sheet-name").fill("Changed");
    await sheet.getByTestId("bottom-sheet-close").click();
    await expect(sheet).not.toBeVisible();
    await page.getByTestId("owner-receipt-businesses-add").click();

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add business");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("");
    expect(supa.calls("update_receipt_business")).toEqual([]);
    expect(supa.calls("create_receipt_business")).toEqual([]);
  });

  test("deleting asks first, cancel changes nothing, confirm removes it", async ({ page, supa }) => {
    supa.rpc("delete_receipt_business", "receipts/business-delete");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await runRowAction(page.getByTestId(row(MAIN_STATION)), "delete");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Main refilling station. A business that still has receipts can't be deleted.");

    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    expect(supa.calls("delete_receipt_business")).toEqual([]);

    await runRowAction(page.getByTestId(row(MAIN_STATION)), "delete");
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, businesses: [] }) });
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Deleted");
    await expect(page.getByTestId("empty-state-title")).toHaveText("No businesses yet");
    expect(supa.calls("delete_receipt_business")).toEqual([{ id: MAIN_STATION }]);
  });

  test("deleting a business that is already gone shows the server's message and no success toast", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/delete_receipt_business/ });
    supa.rpc("delete_receipt_business", "receipts/business-delete-missing");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    await runRowAction(page.getByTestId(row(MAIN_STATION)), "delete");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Business not found.");
    await expect(page.getByTestId("toast-message")).toHaveCount(1);
    await expect(page.getByTestId(row(MAIN_STATION))).toBeVisible();
    expect(supa.calls("list_receipt_options")).toHaveLength(1);
  });
});
