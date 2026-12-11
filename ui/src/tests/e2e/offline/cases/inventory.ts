import { pressDigits } from "../../cashier/numberPad.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { expect, type TSupabaseMock } from "../../support/test.ts";
import { mockReceiptStorage } from "../../owner/receipts/support.ts";
import type { TQueuedCase, TQueuedCtx } from "../support.ts";

const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const WATER_500 = "00000000-0000-4000-8000-000400000005";
const CAP = "00000000-0000-4000-8000-000500000001";

const TINY_PDF =
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
const SEDIMENT_FILTER = "00000000-0000-4000-8000-000500000003";

function mockProducts(supa: TSupabaseMock) {
  supa.rpc("list_products", "products/list");
  supa.rpc("list_price_tiers", "pricing/tiers");
}

async function openProducts({ page }: TQueuedCtx) {
  await page.goto("/owner/inventory");
  await expect(page.getByTestId(`data-table-row-${ROUND_REFILL}`)).toBeVisible();
}

async function openConsumables({ page }: TQueuedCtx) {
  await page.goto("/owner/inventory/consumables");
  await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
}

async function warmRowSheet({ page, row, action, ready }: { page: TQueuedCtx["page"]; row: string; action: string; ready: string }) {
  await runRowAction(page.getByTestId(row), action);
  await expect(page.getByTestId(ready)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ready)).toBeHidden();
}

export const INVENTORY_CASES: TQueuedCase[] = [
  {
    name: "product add closes and says saved offline",
    fns: ["create_product"],
    mock: mockProducts,
    open: openProducts,
    act: async ({ page }) => {
      await page.getByTestId("products-add").click();
      await page.getByTestId("product-add-name").fill("[TEST] Offline product");
      await page.getByTestId("product-add-price").fill("40");
      await page.getByTestId("product-add-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("product-add-save")).toBeHidden();
    },
  },
  {
    name: "product edit closes and says saved offline",
    fns: ["update_product"],
    mock: mockProducts,
    open: openProducts,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${ROUND_REFILL}`), "edit");
      await page.getByTestId("product-edit-name").fill("Round Container Refill 2");
      await page.getByTestId("product-edit-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("product-edit-save")).toBeHidden();
    },
  },
  {
    name: "product price closes and says saved offline",
    fns: ["create_price"],
    mock: mockProducts,
    open: openProducts,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${ROUND_REFILL}`), "change-price");
      await page.getByTestId("product-price-amount").fill("36");
      await page.getByTestId("product-price-effective-from").fill("2026-12-20");
      await page.getByTestId("product-price-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("product-price-save")).toBeHidden();
    },
  },
  {
    name: "price tier closes and says saved offline",
    fns: ["set_price_tier"],
    mock: mockProducts,
    open: async (ctx) => {
      await openProducts(ctx);
      await warmRowSheet({ page: ctx.page, row: `data-table-row-${ROUND_REFILL}`, action: "wholesale-prices", ready: "product-tier-wholesale-1" });
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${ROUND_REFILL}`), "wholesale-prices");
      await expect(page.getByTestId("product-tier-wholesale-1")).toBeVisible();
      await page.getByTestId("product-tier-audience").click();
      await page.getByTestId("select-option-wholesale").click();
      await page.getByTestId("product-tier-min-qty").fill("5");
      await page.getByTestId("product-tier-amount").fill("28");
      await page.getByTestId("product-tier-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("product-tier-min-qty")).toHaveValue("");
      await expect(page.getByTestId("product-tier-amount")).toHaveValue("");
      await expect(page.getByTestId("product-tier-wholesale-5")).toHaveCount(0);
    },
  },
  {
    name: "variation add closes and says saved offline",
    fns: ["create_variation"],
    mock: mockProducts,
    open: openProducts,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${WATER_500}`), "add-variation");
      await page.getByTestId("product-variation-label").fill("2L");
      await page.getByTestId("product-variation-price").fill("20");
      await page.getByTestId("product-variation-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("product-variation-save")).toBeHidden();
    },
  },
  {
    name: "consumable add closes and says saved offline",
    fns: ["create_consumable"],
    mock: (supa) => supa.rpc("list_consumables", "consumables/list"),
    open: openConsumables,
    act: async ({ page }) => {
      await page.getByTestId("consumables-add").click();
      await page.getByTestId("consumable-add-name").fill("[TEST] Offline consumable");
      await page.getByTestId("consumable-add-unit").fill("pcs");
      await page.getByTestId("consumable-add-reorder-level").fill("10");
      await page.getByTestId("consumable-add-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("consumable-add-save")).toBeHidden();
    },
  },
  {
    name: "consumable usage closes and says saved offline",
    fns: ["put_consumable_usages"],
    mock: (supa) => {
      supa.rpc("list_consumables", "consumables/list");
      supa.rpc("list_products", "products/list");
    },
    open: async (ctx) => {
      await openConsumables(ctx);
      await warmRowSheet({ page: ctx.page, row: `data-table-row-${CAP}`, action: "usage", ready: "consumable-usage-save" });
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "usage");
      await page.getByTestId("consumable-usage-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("consumable-usage-save")).toBeHidden();
    },
  },
  {
    name: "owner stock take closes and says saved offline",
    fns: ["create_stock_entry"],
    mock: (supa) => supa.rpc("list_consumables", "consumables/list"),
    open: openConsumables,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "stock-take");
      await page.getByTestId("stock-take-counted").fill("1800");
      await page.getByTestId("stock-take-reason").fill("Monthly count");
      await page.getByTestId("stock-take-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("stock-take-sheet")).toBeHidden();
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
  },
  {
    name: "owner restock closes and says saved offline",
    fns: ["create_stock_entry"],
    mock: (supa) => supa.rpc("list_consumables", "consumables/list"),
    open: openConsumables,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CAP}`), "restock");
      await pressDigits(page.getByTestId("stock-restock-pad"), "50");
      await page.getByTestId("stock-restock-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("stock-restock-sheet")).toBeHidden();
      await expect(page.getByTestId(`cell-${CAP}-onHand`)).toHaveText("1863 pc");
    },
  },
  {
    name: "maintenance log closes and says saved offline",
    fns: ["create_maintenance_log"],
    mock: (supa) => {
      supa.rpc("list_maintenance", "maintenance/list");
      supa.rpc("list_meter_readings", "meter-readings/list");
    },
    open: async ({ page }) => {
      await page.goto("/owner/inventory/maintenance");
      await expect(page.getByTestId(`data-table-row-${SEDIMENT_FILTER}`)).toBeVisible();
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${SEDIMENT_FILTER}`), "log-replacement");
      await page.getByTestId("maintenance-log-meter").fill("5000");
      await page.getByTestId("maintenance-log-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("maintenance-log-save")).toBeHidden();
    },
  },
  {
    name: "lab test with a PDF closes and says saved offline",
    fns: ["create_file", "create_lab_test"],
    mock: (supa) => {
      supa.rpc("list_water_readings", "water/readings");
      supa.rpc("list_lab_tests", "water/lab-tests");
    },
    open: async ({ page }) => {
      await mockReceiptStorage(page);
      await page.goto("/owner/inventory/water-quality");
      await expect(page.getByTestId("water-lab-test-add")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("water-lab-test-add").click();
      await page.getByTestId("water-lab-test-type").fill("Bacteriological");
      await page.getByTestId("water-lab-test-result").fill("Pass");
      await page.getByTestId("water-lab-test-next-due").fill("2027-03-01");
      await page.getByTestId("file-input-control").setInputFiles({ name: "lab-report.pdf", mimeType: "application/pdf", buffer: Buffer.from(TINY_PDF) });
      await page.getByTestId("water-lab-test-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("water-lab-test-save")).toBeHidden();
    },
  },
];

function mockReadings(supa: TSupabaseMock) {
  supa.rpc("list_water_readings", "water/list");
  supa.rpc("list_meter_readings", "meter/list");
}

async function openLogs({ page }: TQueuedCtx) {
  await page.goto("/staff/logs");
  await expect(page.getByTestId("water-table").getByTestId("panel-count")).toBeVisible();
}

export const READING_CASES: TQueuedCase[] = [
  {
    name: "water reading closes without the Saved toast",
    fns: ["create_water_reading"],
    mock: mockReadings,
    open: openLogs,
    act: async ({ page }) => {
      await page.getByTestId("reading-open").click();
      await pressDigits(page.getByTestId("reading-tds-pad"), "8");
      await page.getByTestId("reading-ph").fill("7.2");
      await page.getByTestId("reading-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("reading-sheet")).toBeHidden();
    },
  },
  {
    name: "water and meter reading queue both and say saved offline for each",
    fns: ["create_water_reading", "create_meter_reading"],
    toastCount: 2,
    mock: mockReadings,
    open: openLogs,
    act: async ({ page }) => {
      await page.getByTestId("reading-open").click();
      await pressDigits(page.getByTestId("reading-tds-pad"), "8");
      await pressDigits(page.getByTestId("reading-meter-pad"), "5000");
      await page.getByTestId("reading-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("reading-sheet")).toBeHidden();
    },
  },
];
