import type { TReceiptOptions } from "@wrs/contract/receipt";

import { expect, test } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";
import { LUNCH, MEALS } from "./support.ts";

const ROUTE = "/owner/receipts/categories";
const DINNER = "00000000-0000-4000-8000-500200000012";

function row(id: string) {
  return `data-table-row-${id}`;
}

function withMeals(body: TReceiptOptions, edit: (category: TReceiptOptions["categories"][number]) => TReceiptOptions["categories"][number]): TReceiptOptions {
  return { ...body, categories: body.categories.map((category) => (category.id === MEALS ? edit(category) : category)) };
}

test.describe("Owner receipt categories", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_receipt_options", "receipts/options");
  });

  test("lists every category followed by its subcategories, with receipt counts", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) =>
        withMeals(body, (category) => ({
          ...category,
          receiptCount: 3,
          children: category.children.map((child) => ({ ...child, receiptCount: child.id === LUNCH ? 2 : 1 })),
        })),
    });

    await page.goto(ROUTE);

    await expect(page.getByTestId("panel-count")).toHaveText("15 records");
    await expect(page.getByTestId(`cell-${MEALS}-name`)).toHaveText("Meals");
    await expect(page.getByTestId(`cell-${MEALS}-receiptCount`)).toHaveText("3");
    await expect(page.getByTestId(`cell-${LUNCH}-name`)).toHaveText("Lunch");
    await expect(page.getByTestId(`cell-${LUNCH}-receiptCount`)).toHaveText("2");
    await expect(page.getByTestId(`cell-${DINNER}-name`)).toHaveText("Dinner");
    await expect(page.getByTestId(`cell-${DINNER}-receiptCount`)).toHaveText("1");
  });

  test("only a top-level category offers Add subcategory", async ({ page }) => {
    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MEALS))).toBeVisible();

    await page.getByTestId(row(MEALS)).getByTestId("row-actions-trigger").click();
    await expect(page.getByTestId(row(MEALS)).getByTestId("row-actions-item-add-subcategory")).toBeVisible();
    await expect(page.getByTestId(row(MEALS)).getByTestId("row-actions-item-rename")).toBeVisible();
    await expect(page.getByTestId(row(MEALS)).getByTestId("row-actions-item-delete")).toBeVisible();
    await page.getByTestId(row(MEALS)).getByTestId("row-actions-trigger").click();

    await page.getByTestId(row(LUNCH)).getByTestId("row-actions-trigger").click();
    await expect(page.getByTestId(row(LUNCH)).getByTestId("row-actions-item-rename")).toBeVisible();
    await expect(page.getByTestId(row(LUNCH)).getByTestId("row-actions-item-delete")).toBeVisible();
    await expect(page.getByTestId(row(LUNCH)).getByTestId("row-actions-item-add-subcategory")).toHaveCount(0);
  });

  test("no categories shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_receipt_options", { fixture: "receipts/options", transform: (body) => ({ ...body, categories: [] }) });

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-title")).toHaveText("No categories yet");
    await expect(page.getByTestId("empty-state-description")).toHaveText("Add categories like Meals or Supplies, then subcategories under them.");
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_receipt_options/ });
    supa.rpc("list_receipt_options", SERVER_ERROR);

    await page.goto(ROUTE);

    await expect(page.getByTestId("empty-state-description")).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_receipt_options", "receipts/options");
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(row(MEALS))).toBeVisible();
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
    await expect(page.getByTestId(row(MEALS))).toHaveCount(0);
  });

  test("adding a category sends only its name and shows it", async ({ page, supa }) => {
    supa.rpc("create_receipt_category", "receipts/category-create");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MEALS))).toBeVisible();
    await page.getByTestId("owner-receipt-categories-add").click();

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add category");
    await expect(sheet.getByTestId("receipt-name-sheet-save")).toBeDisabled();

    const created = supa.fixture("create_receipt_category", "receipts/category-create");

    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) => ({ ...body, categories: [...body.categories, { id: created.id, name: created.name, receiptCount: 0, children: [] }] }),
    });

    await sheet.getByTestId("receipt-name-sheet-name").fill("  [TEST] Rent  ");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(sheet).not.toBeVisible();
    await expect(page.getByTestId(`cell-${created.id}-name`)).toHaveText("[TEST] Rent");
    expect(supa.calls("create_receipt_category")).toEqual([{ body: { name: "[TEST] Rent" } }]);
  });

  test("adding a subcategory sends its parent, and the next Add category has none", async ({ page, supa }) => {
    supa.rpc("create_receipt_category", "receipts/category-create-sub");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MEALS))).toBeVisible();
    await runRowAction(page.getByTestId(row(MEALS)), "add-subcategory");

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Add category");

    const created = supa.fixture("create_receipt_category", "receipts/category-create-sub");

    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) =>
        withMeals(body, (category) => ({ ...category, children: [...category.children, { id: created.id, name: created.name, receiptCount: 0 }] })),
    });

    await sheet.getByTestId("receipt-name-sheet-name").fill("[TEST] Snacks");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${created.id}-name`)).toHaveText("[TEST] Snacks");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");

    supa.rpc("create_receipt_category", "receipts/category-create");
    await page.getByTestId("owner-receipt-categories-add").click();
    await sheet.getByTestId("receipt-name-sheet-name").fill("[TEST] Rent");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message").last()).toHaveText("Saved");
    expect(supa.calls("create_receipt_category")).toEqual([{ body: { name: "[TEST] Snacks", parentId: MEALS } }, { body: { name: "[TEST] Rent" } }]);
  });

  test("a name already used shows the error in the sheet and keeps the name", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_receipt_category/ });
    supa.rpc("create_receipt_category", "receipts/category-duplicate");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(MEALS))).toBeVisible();
    await page.getByTestId("owner-receipt-categories-add").click();
    await page.getByTestId("receipt-name-sheet-name").fill("Meals");
    await page.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("receipt-name-sheet").getByTestId("field-error")).toHaveText("A category with this name already exists.");
    await expect(page.getByTestId("receipt-name-sheet-name")).toHaveValue("Meals");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("renaming opens with the current name and sends the new one", async ({ page, supa }) => {
    supa.rpc("update_receipt_category", "receipts/category-rename");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(LUNCH))).toBeVisible();
    await runRowAction(page.getByTestId(row(LUNCH)), "rename");

    const sheet = page.getByTestId("receipt-name-sheet");

    await expect(sheet.getByTestId("bottom-sheet-title")).toHaveText("Rename category");
    await expect(sheet.getByTestId("receipt-name-sheet-name")).toHaveValue("Lunch");

    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) =>
        withMeals(body, (category) => ({
          ...category,
          children: category.children.map((child) => (child.id === LUNCH ? { ...child, name: "Lunch break" } : child)),
        })),
    });

    await sheet.getByTestId("receipt-name-sheet-name").fill("Lunch break");
    await sheet.getByTestId("receipt-name-sheet-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${LUNCH}-name`)).toHaveText("Lunch break");
    expect(supa.calls("update_receipt_category")).toEqual([{ id: LUNCH, body: { name: "Lunch break" } }]);
  });

  test("deleting warns about subcategories and receipts, cancel changes nothing, confirm removes it", async ({ page, supa }) => {
    supa.rpc("delete_receipt_category", "receipts/category-delete");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(DINNER))).toBeVisible();
    await runRowAction(page.getByTestId(row(DINNER)), "delete");

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Dinner. Its subcategories are deleted too, and its receipts become uncategorized.");

    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveCount(0);
    expect(supa.calls("delete_receipt_category")).toEqual([]);

    await runRowAction(page.getByTestId(row(DINNER)), "delete");

    supa.rpc("list_receipt_options", {
      fixture: "receipts/options",
      transform: (body) => withMeals(body, (category) => ({ ...category, children: category.children.filter((child) => child.id !== DINNER) })),
    });

    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Deleted");
    await expect(page.getByTestId(row(DINNER))).toHaveCount(0);
    await expect(page.getByTestId("panel-count")).toHaveText("14 records");
    expect(supa.calls("delete_receipt_category")).toEqual([{ id: DINNER }]);
  });

  test("deleting a category that is already gone shows the server's message and no success toast", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/delete_receipt_category/ });
    supa.rpc("delete_receipt_category", "receipts/category-delete-missing");

    await page.goto(ROUTE);
    await expect(page.getByTestId(row(DINNER))).toBeVisible();
    await runRowAction(page.getByTestId(row(DINNER)), "delete");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Category not found.");
    await expect(page.getByTestId("toast-message")).toHaveCount(1);
    await expect(page.getByTestId(row(DINNER))).toBeVisible();
  });
});
