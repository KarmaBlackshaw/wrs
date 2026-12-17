import { expect, type TSupabaseMock } from "../../support/test.ts";
import type { TQueuedCase, TQueuedCtx } from "../support.ts";

const AQUAPACK = "00000000-0000-4000-8000-003600000001";
const ORDERED_PO = "00000000-0000-4000-8000-003700000001";
const DRAFT_PO = "00000000-0000-4000-8000-003700000002";
const CAP = "00000000-0000-4000-8000-000500000001";

function mockLookups(supa: TSupabaseMock) {
  supa.rpc("list_supplier_options", "suppliers/options");
  supa.rpc("list_products", "products/list");
  supa.rpc("list_consumables", "consumables/list");
}

function mockOrder({ supa, detail }: { supa: TSupabaseMock; detail: string }) {
  supa.rpc("get_purchase_order", { status: 200, body: supa.fixture("get_purchase_order", detail) });
  supa.rpc("list_attachments", "attachments/list-purchase-order");
  mockLookups(supa);
}

async function warmSheet({ page, opener, ready }: { page: TQueuedCtx["page"]; opener: string; ready: string }) {
  await page.getByTestId(opener).click();
  await expect(page.getByTestId(ready)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ready)).toBeHidden();
}

async function openOrder({ page, id, status }: { page: TQueuedCtx["page"]; id: string; status: string }) {
  await page.goto(`/owner/inventory/purchase-orders/${id}`);
  await expect(page.getByTestId("purchase-order-status")).toHaveText(status);
}

async function confirmAction({ page, opener }: { page: TQueuedCtx["page"]; opener: string }) {
  await page.getByTestId(opener).click();
  await page.getByTestId("confirm-dialog-confirm").click();
}

export const PURCHASING_CASES: TQueuedCase[] = [
  {
    name: "purchase order create closes and says saved offline",
    fns: ["create_purchase_order"],
    mock: (supa) => {
      mockLookups(supa);
      supa.rpc("list_purchase_orders", "purchase-orders/list");
    },
    open: async ({ page }) => {
      await page.goto("/owner/inventory/purchase-orders");
      await expect(page.getByTestId("panel-count")).toHaveText("3 records");
      await warmSheet({ page, opener: "purchase-orders-new", ready: "purchase-order-form-submit" });
    },
    act: async ({ page }) => {
      await page.getByTestId("purchase-orders-new").click();
      await page.getByTestId("purchase-order-form-supplier").click();
      await page.getByTestId(`select-option-${AQUAPACK}`).filter({ visible: true }).click();
      await page.getByTestId("purchase-order-form-line-1-item").click();
      await page.getByTestId(`select-option-consumable:${CAP}`).filter({ visible: true }).click();
      await page.getByTestId("purchase-order-form-line-1-qty").fill("10");
      await page.getByTestId("purchase-order-form-line-1-unit-cost").fill("3");
      await page.getByTestId("purchase-order-form-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("purchase-order-form-submit")).toBeHidden();
      await expect(page).toHaveURL(/\/owner\/inventory\/purchase-orders$/);
    },
  },
  {
    name: "purchase order edit closes and says saved offline",
    fns: ["update_purchase_order"],
    mock: (supa) => mockOrder({ supa, detail: "purchase-orders/detail-draft" }),
    open: async (ctx) => {
      await openOrder({ page: ctx.page, id: DRAFT_PO, status: "Draft" });
      await warmSheet({ page: ctx.page, opener: "purchase-order-edit", ready: "purchase-order-form-submit" });
    },
    act: async ({ page }) => {
      await page.getByTestId("purchase-order-edit").click();
      await page.getByTestId("purchase-order-form-notes").fill("[TEST] edited offline");
      await page.getByTestId("purchase-order-form-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("purchase-order-form-submit")).toBeHidden();
      await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");
    },
  },
  {
    name: "purchase order receive closes and says saved offline",
    fns: ["receive_purchase_order"],
    mock: (supa) => mockOrder({ supa, detail: "purchase-orders/detail-ordered" }),
    open: ({ page }) => openOrder({ page, id: ORDERED_PO, status: "Ordered" }),
    act: async ({ page }) => {
      await page.getByTestId("purchase-order-receive").click();
      await page.getByTestId("purchase-order-receive-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("purchase-order-receive-submit")).toBeHidden();
      await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");
    },
  },
  {
    name: "purchase order send says saved offline without the done toast",
    fns: ["send_purchase_order"],
    mock: (supa) => mockOrder({ supa, detail: "purchase-orders/detail-draft" }),
    open: ({ page }) => openOrder({ page, id: DRAFT_PO, status: "Draft" }),
    act: ({ page }) => confirmAction({ page, opener: "purchase-order-send" }),
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");
    },
  },
  {
    name: "purchase order cancel says saved offline without the done toast",
    fns: ["cancel_purchase_order"],
    mock: (supa) => mockOrder({ supa, detail: "purchase-orders/detail-ordered" }),
    open: ({ page }) => openOrder({ page, id: ORDERED_PO, status: "Ordered" }),
    act: ({ page }) => confirmAction({ page, opener: "purchase-order-cancel" }),
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");
    },
  },
  {
    name: "purchase order close says saved offline without the done toast",
    fns: ["close_purchase_order"],
    mock: (supa) => mockOrder({ supa, detail: "purchase-orders/receive-partial-owner" }),
    open: ({ page }) => openOrder({ page, id: ORDERED_PO, status: "Partly received" }),
    act: ({ page }) => confirmAction({ page, opener: "purchase-order-close" }),
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId("purchase-order-status")).toHaveText("Partly received");
    },
  },
  {
    name: "container movement closes and says saved offline",
    fns: ["create_movement"],
    mock: (supa) => supa.rpc("list_movements", "containers/movements"),
    open: async ({ page }) => {
      await page.goto("/owner/containers/movements");
      await expect(page.getByTestId("panel-count")).toHaveText("1387 records");
    },
    act: async ({ page }) => {
      await page.getByTestId("movements-record").click();
      await page.getByTestId("movement-reason").fill("Cracked handle");
      await page.getByTestId("movement-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("movement-reason")).toBeHidden();
    },
  },
];
