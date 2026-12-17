import { TINY_PNG, JOLLIBEE, MAIN_STATION, mockReceiptStorage, withReceipts } from "../../owner/receipts/support.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { hasQuery } from "../../support/query.ts";
import { expect, type TSupabaseMock } from "../../support/test.ts";
import type { TQueuedCase, TQueuedCtx } from "../support.ts";

const VILLARUEL = "00000000-0000-4000-8000-000300000002";
const WALK_IN_ROW = "data-table-row-e3a08ae1-a26b-4692-bc0d-66b61822f9a7";
const CUSTOMER_APPROVAL_ROW = "customer:cea12c0f-527e-4e97-8c48-68b26ada25bc";
const VOID_APPROVAL_ROW = "void:7b8d83a4-dbb9-4703-983c-c5eb8e5ade0e";
const FIRST_EXPENSE = "fada3976-cd4d-491f-bb46-23b9f65205d2";

function mockLedger(supa: TSupabaseMock) {
  supa.rpc("get_customer_ledger", "receivables/ledger");
}

async function openLedger({ page }: TQueuedCtx) {
  await page.goto(`/owner/receivables/${VILLARUEL}`);
  await expect(page.getByTestId("owner-receivable-stats")).toBeVisible();
}

function mockApprovals(supa: TSupabaseMock) {
  supa.rpc("list_approvals", { fixture: "approvals/pending", when: hasQuery({ status: "pending" }) });
}

async function openApprovals({ page }: TQueuedCtx) {
  await page.goto("/owner/approvals");
  await expect(page.getByTestId("panel-count")).toHaveText("6 records");
}

function mockReceipts(supa: TSupabaseMock) {
  supa.rpc("list_receipt_options", "receipts/options");
  supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
}

async function openReceipts({ page }: TQueuedCtx) {
  await mockReceiptStorage(page);
  await page.goto("/owner/receipts");
  await expect(page.getByTestId(`data-table-row-${JOLLIBEE.id}`)).toBeVisible();
}

function mockExpenses(supa: TSupabaseMock) {
  supa.rpc("list_expenses", "expenses/list");
  supa.rpc("list_expense_categories", "expenses/categories");
  supa.rpc("list_consumables", "consumables/list");
}

async function openExpenses({ page }: TQueuedCtx) {
  await page.goto("/owner/money/expenses");
  await expect(page.getByTestId("expenses-total")).toBeVisible();
}

async function warmSheet({ page, opener, ready }: { page: TQueuedCtx["page"]; opener: string; ready: string }) {
  await page.getByTestId(opener).click();
  await expect(page.getByTestId(ready)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ready)).toBeHidden();
}

export const MONEY_CASES: TQueuedCase[] = [
  {
    name: "receivable payment closes and says saved offline",
    fns: ["record_receivable_payment"],
    mock: mockLedger,
    open: openLedger,
    act: async ({ page }) => {
      await page.getByTestId("owner-receivable-record-payment").click();
      await page.getByTestId("receivable-payment-amount").fill("100");
      await page.getByTestId("receivable-payment-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("receivable-payment-submit")).toBeHidden();
      await expect(page.getByTestId("owner-receivable-stats")).toContainText("₱280.00");
    },
  },
  {
    name: "receivable adjustment closes and says saved offline",
    fns: ["create_credit_adjustment"],
    mock: mockLedger,
    open: openLedger,
    act: async ({ page }) => {
      await page.getByTestId("owner-receivable-add-adjustment").click();
      await page.getByTestId("receivable-adjustment-amount").fill("50");
      await page.getByTestId("receivable-adjustment-reason").fill("[TEST] offline write-off");
      await page.getByTestId("receivable-adjustment-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("receivable-adjustment-submit")).toBeHidden();
    },
  },
  {
    name: "setting edit closes and says saved offline",
    fns: ["create_setting"],
    mock: (supa) => {
      supa.rpc("list_settings", "settings/list");
      supa.rpc("list_container_types", "containers/types");
    },
    open: async ({ page }) => {
      await page.goto("/owner/settings");
      await expect(page.getByTestId("cell-rider.dailyQuota-value")).toBeVisible();
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId("data-table-row-rider.dailyQuota"), "edit");
      await page.getByTestId("setting-number").fill("120");
      await page.getByTestId("setting-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("setting-save")).toBeHidden();
    },
  },
  {
    name: "owner void request closes and says saved offline",
    fns: ["create_void"],
    mock: (supa) => supa.rpc("list_sales", "sales/list"),
    open: async ({ page }) => {
      await page.goto("/owner/sales");
      await expect(page.getByTestId("panel-count")).toHaveText("756 records");
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(WALK_IN_ROW), "void");
      await page.getByTestId("void-request-reason").fill("[TEST] entered twice");
      await page.getByTestId("void-request-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("void-request-submit")).toBeHidden();
    },
  },
  {
    name: "approval decide says saved offline without the success toast",
    fns: ["approve_customer"],
    mock: mockApprovals,
    open: openApprovals,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${CUSTOMER_APPROVAL_ROW}`), "approve");
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${CUSTOMER_APPROVAL_ROW}`)).toBeVisible();
    },
  },
  {
    name: "approval reject says saved offline and keeps the request listed",
    fns: ["reject_void"],
    mock: mockApprovals,
    open: openApprovals,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${VOID_APPROVAL_ROW}`), "reject");
      await page.getByTestId("reason-sheet-reason").fill("Sale was correct");
      await page.getByTestId("reason-sheet-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("reason-sheet-submit")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${VOID_APPROVAL_ROW}`)).toBeVisible();
    },
  },
  {
    name: "receipt create closes and says saved offline",
    fns: ["create_file", "create_receipt"],
    mock: mockReceipts,
    open: async (ctx) => {
      await openReceipts(ctx);
      await warmSheet({ page: ctx.page, opener: "owner-receipts-scan", ready: "receipt-sheet" });
    },
    act: async ({ page }) => {
      await page.getByTestId("owner-receipts-scan").click();

      const sheet = page.getByTestId("receipt-sheet");

      await sheet.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });
      await sheet.getByTestId("receipt-sheet-merchant").fill("[TEST] Offline merchant");
      await sheet.getByTestId("receipt-sheet-total").fill("120");
      await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();
      await expect(sheet.getByTestId("receipt-sheet-save")).toBeEnabled();
      await sheet.getByTestId("receipt-sheet-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("receipt-sheet")).toBeHidden();
    },
  },
  {
    name: "receipt delete keeps the row and says saved offline",
    fns: ["delete_receipt"],
    mock: mockReceipts,
    open: openReceipts,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${JOLLIBEE.id}`), "delete");
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${JOLLIBEE.id}`)).toBeVisible();
    },
  },
  {
    name: "receipt business add closes and says saved offline",
    fns: ["create_receipt_business"],
    mock: (supa) => supa.rpc("list_receipt_options", "receipts/options"),
    open: async ({ page }) => {
      await page.goto("/owner/receipts/businesses");
      await expect(page.getByTestId(`data-table-row-${MAIN_STATION}`)).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("owner-receipt-businesses-add").click();
      await page.getByTestId("receipt-name-sheet-name").fill("[TEST] Spare parts");
      await page.getByTestId("receipt-name-sheet-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("receipt-name-sheet")).toBeHidden();
    },
  },
  {
    name: "receipt business remove keeps the row and says saved offline",
    fns: ["delete_receipt_business"],
    mock: (supa) => supa.rpc("list_receipt_options", "receipts/options"),
    open: async ({ page }) => {
      await page.goto("/owner/receipts/businesses");
      await expect(page.getByTestId(`data-table-row-${MAIN_STATION}`)).toBeVisible();
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${MAIN_STATION}`), "delete");
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${MAIN_STATION}`)).toBeVisible();
    },
  },
  {
    name: "expense add without a photo closes and says saved offline",
    fns: ["create_expense"],
    mock: mockExpenses,
    open: async (ctx) => {
      await openExpenses(ctx);
      await warmSheet({ page: ctx.page, opener: "owner-expenses-add", ready: "expense-save" });
    },
    act: async ({ page }) => {
      await page.getByTestId("owner-expenses-add").click();
      await page.getByTestId("expense-amount").fill("125.50");
      await page.getByTestId("expense-note").fill("[TEST] offline expense");
      await page.getByTestId("expense-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("expense-save")).toBeHidden();
    },
  },
  {
    name: "expense delete keeps the row and says saved offline",
    fns: ["delete_expense"],
    mock: mockExpenses,
    open: openExpenses,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${FIRST_EXPENSE}`), "delete");
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-confirm")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${FIRST_EXPENSE}`)).toBeVisible();
    },
  },
];
