import { expect, test, type TSupabaseMock } from "../support/test.ts";
import { runRowAction } from "../support/rowActions.ts";
import { pressDigits } from "./numberPad.ts";

const CAP = "00000000-0000-4000-8000-000500000001";

const SEDIMENT = "00000000-0000-4000-8000-000500000003";

function mockStock(supa: TSupabaseMock) {
  supa.rpc("list_consumables", "consumables/list");
}

test.describe("Stock", () => {
  test.use({ user: "cashier" });

  test("lists the consumables with what is on hand and their status", async ({ page, supa }) => {
    mockStock(supa);

    await page.goto("/cashier/stock");

    await expect(page.getByTestId("panel-count")).toHaveText("7 records");
    await expect(page.getByTestId(`cell-${CAP}-name`)).toHaveText("Cap");
    await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    await expect(page.getByTestId(`cell-${CAP}-status`)).toBeEmpty();
    await expect(page.getByTestId(`cell-${SEDIMENT}-onHand`)).toHaveText("3 pc");
    await expect(page.getByTestId(`cell-${SEDIMENT}-status`)).toHaveText("Reorder soon");
  });

  test("says so when there are no consumables", async ({ page, supa }) => {
    supa.rpc("list_consumables", { fixture: "consumables/list", transform: () => [] });

    await page.goto("/cashier/stock");

    await expect(page.getByTestId("stock-table")).toContainText("No consumables yet.");
  });

  test("shows the load error and recovers on retry", async ({ page, supa, qaGuard }) => {
    supa.rpc("list_consumables", { status: 500, body: { code: "XX000", message: "boom", details: null, hint: null } });
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_consumables/ });

    await page.goto("/cashier/stock");
    await expect(page.getByTestId("stock-table")).toContainText("Something went wrong.");

    mockStock(supa);
    await page.getByTestId("data-table-retry").click();

    await expect(page.getByTestId(`cell-${CAP}-name`)).toHaveText("Cap");
  });

  test("restocks a consumable and shows the new quantity", async ({ page, supa }) => {
    mockStock(supa);
    supa.rpc("create_stock_entry", "stock/restock-cashier");

    await page.goto("/cashier/stock");
    await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "restock");

    await expect(page.getByTestId("stock-restock-sheet")).toBeVisible();
    await expect(page.getByTestId("stock-restock-name")).toHaveText("Cap");
    await expect(page.getByTestId("stock-restock-amount")).toHaveText("0 pc");
    await expect(page.getByTestId("stock-restock-submit")).toBeDisabled();
    await expect(page.getByTestId("stock-restock-suggestion")).toHaveCount(0);

    supa.rpc("list_consumables", {
      fixture: "consumables/list",
      transform: (consumables) => consumables.map((consumable) => (consumable.id === CAP ? { ...consumable, onHand: consumable.onHand + 50 } : consumable)),
    });

    await pressDigits(page.getByTestId("stock-restock-pad"), "50");
    await expect(page.getByTestId("stock-restock-amount")).toHaveText("50 pc");
    await page.getByTestId("stock-restock-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId("stock-restock-sheet")).toBeHidden();
    await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1913 pc");
    expect(supa.calls("create_stock_entry")).toEqual([{ body: { kind: "restock", consumableId: CAP, qty: 50 } }]);
  });

  test("suggests the top-up to the reorder level for a low consumable", async ({ page, supa }) => {
    supa.rpc("list_consumables", {
      fixture: "consumables/list",
      transform: (consumables) =>
        consumables.map((consumable) => (consumable.id === CAP ? { ...consumable, onHand: 150, stockStatus: "reorder" } : consumable)),
    });

    await page.goto("/cashier/stock");
    await expect(page.getByTestId(`cell-${CAP}-status`)).toHaveText("Reorder now");
    await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "restock");

    await expect(page.getByTestId("stock-restock-suggestion")).toHaveText("Use 50 (top up to reorder level)");
    await page.getByTestId("stock-restock-suggestion").click();
    await expect(page.getByTestId("stock-restock-amount")).toHaveText("50 pc");
    await expect(page.getByTestId("stock-restock-submit")).toBeEnabled();
  });

  test("records a stock-take once the count and the reason are filled in", async ({ page, supa }) => {
    mockStock(supa);
    supa.rpc("create_stock_entry", "stock/stock-take-cashier");

    await page.goto("/cashier/stock");
    await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "stock-take");

    await expect(page.getByTestId("stock-take-sheet")).toBeVisible();
    await expect(page.getByTestId("stock-take-counted")).toHaveValue("1863");
    await expect(page.getByTestId("stock-take-block-reason")).toHaveText("Enter a reason for the count.");
    await expect(page.getByTestId("stock-take-submit")).toBeDisabled();

    await page.getByTestId("stock-take-counted").fill("");
    await expect(page.getByTestId("stock-take-block-reason")).toHaveText("Enter the counted quantity.");

    supa.rpc("list_consumables", {
      fixture: "consumables/list",
      transform: (consumables) => consumables.map((consumable) => (consumable.id === CAP ? { ...consumable, onHand: 1800 } : consumable)),
    });

    await page.getByTestId("stock-take-counted").fill("1800");
    await page.getByTestId("stock-take-reason").fill("Monthly count");
    await expect(page.getByTestId("stock-take-block-reason")).toHaveCount(0);
    await page.getByTestId("stock-take-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");
    await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1800 pc");
    expect(supa.calls("create_stock_entry")).toEqual([{ body: { kind: "stock_take", consumableId: CAP, counted: 1800, reason: "Monthly count" } }]);
  });
});
