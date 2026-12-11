import { expect, type TSupabaseMock } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";
import type { TQueuedCase, TQueuedCtx } from "../support.ts";

const TERESITA = "00000000-0000-4000-8000-000300000015";
const VILLARUEL = "00000000-0000-4000-8000-000300000002";
const MARIO = "00000000-0000-4000-8000-000100000003";
const RAMIL = "00000000-0000-4000-8000-000100000004";
const ROUND_REFILL = "00000000-0000-4000-8000-000400000001";
const SLIM_REFILL = "00000000-0000-4000-8000-000400000002";

function mockList(supa: TSupabaseMock) {
  supa.rpc("list_customers", "customers/list");
  supa.rpc("list_employee_options", "employees/rider-options");
}

function mockDetail(supa: TSupabaseMock) {
  supa.rpc("list_employee_options", "employees/rider-options");
  supa.rpc("get_customer", "customers/detail");
  supa.rpc("list_deliveries", "delivery/customer");
  supa.rpc("list_payments", "payment/customer");
  supa.rpc("list_deposits", "deposit/customer");
  supa.rpc("list_movements", "containers/movements-customer");
  supa.rpc("list_customer_ownerships", "customers/ownerships");
  supa.rpc("get_customer_pricing", "customers/pricing-detail");
  supa.rpc("list_attachments", "attachments/customer-detail");
}

function mockAccount(supa: TSupabaseMock) {
  supa.rpc("list_employee_options", "employees/rider-options");
  supa.rpc("get_customer", "customers/detail-villaruel");
  supa.rpc("list_deliveries", "delivery/customer-villaruel");
  supa.rpc("list_payments", "payment/customer-villaruel");
  supa.rpc("list_deposits", "deposit/customer-villaruel");
  supa.rpc("list_movements", "containers/movements-villaruel");
  supa.rpc("list_customer_ownerships", "customers/ownerships-villaruel");
  supa.rpc("list_attachments", "attachments/list-customer-villaruel");
  supa.rpc("get_customer_pricing", "customers/pricing-villaruel");
  supa.rpc("list_products", "products/list");
}

async function openList({ page }: TQueuedCtx) {
  await page.goto("/owner/customers");
  await expect(page.getByTestId("panel-count")).toHaveText("16 records");
}

async function openDetail({ page }: TQueuedCtx) {
  await page.goto(`/owner/customers/${TERESITA}`);
  await expect(page.getByTestId("customer-credit-text")).toHaveText("Credit: Not enabled");
}

async function openAccount({ page }: TQueuedCtx) {
  await page.goto(`/owner/customers/${VILLARUEL}`);
  await expect(page.getByTestId(`customer-price-${SLIM_REFILL}`)).toBeVisible();
}

async function warmSheet({ page, opener, ready }: { page: TQueuedCtx["page"]; opener: string; ready: string }) {
  await page.getByTestId(opener).click();
  await expect(page.getByTestId(ready)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(ready)).toBeHidden();
}

export const CUSTOMER_CASES: TQueuedCase[] = [
  {
    name: "customer add closes and says saved offline",
    fns: ["create_customer"],
    mock: mockList,
    open: openList,
    act: async ({ page }) => {
      await page.getByTestId("customers-add").click();
      await page.getByTestId("customer-add-first-name").fill("[TEST] Offline");
      await page.getByTestId("customer-add-last-name").fill("Customer");
      await page.getByTestId("customer-add-phone").fill("09175550101");
      await page.getByTestId("customer-add-address").fill("1 Test St., Taytay, Rizal");
      await page.getByTestId("customer-add-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-add-first-name")).toBeHidden();
    },
  },
  {
    name: "customer distribute closes and says saved offline",
    fns: ["commit_distribution"],
    mock: (supa) => {
      supa.rpc("list_customers", "customers/list-mario");
      supa.rpc("list_employee_options", "employees/rider-options");
      supa.rpc("preview_distribution", "customers/distribute-preview");
    },
    open: async ({ page }) => {
      await page.goto(`/owner/customers?riderId=${MARIO}`);
      await page.getByTestId("customers-distribute").click();
      await page.getByTestId(`checkbox-group-option-${RAMIL}`).click();
      await page.getByTestId("customer-distribute-preview").click();
      await expect(page.getByTestId("customer-distribute-confirm")).toBeEnabled();
    },
    act: async ({ page }) => {
      await page.getByTestId("customer-distribute-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-distribute-confirm")).toBeHidden();
    },
  },
  {
    name: "customer edit closes and says saved offline",
    fns: ["update_customer"],
    mock: mockDetail,
    open: async (ctx) => {
      await openDetail(ctx);
      await warmSheet({ page: ctx.page, opener: "owner-customer-edit", ready: "customer-edit-submit" });
    },
    act: async ({ page }) => {
      await page.getByTestId("owner-customer-edit").click();
      await page.getByTestId("customer-edit-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-edit-submit")).toBeHidden();
    },
  },
  {
    name: "customer credit closes and says saved offline",
    fns: ["set_customer_credit"],
    mock: mockDetail,
    open: openDetail,
    act: async ({ page }) => {
      await page.getByTestId("customer-credit-open").click();
      await page.getByTestId("segmented-control-enabled").click();
      await page.getByTestId("customer-credit-limit").fill("1000");
      await page.getByTestId("customer-credit-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-credit-submit")).toBeHidden();
      await expect(page.getByTestId("customer-credit-text")).toHaveText("Credit: Not enabled");
    },
  },
  {
    name: "customer release closes and says saved offline",
    fns: ["release_customer"],
    mock: mockDetail,
    open: async (ctx) => {
      await openDetail(ctx);
      await warmSheet({ page: ctx.page, opener: "owner-customer-release", ready: "customer-release-rider" });
    },
    act: async ({ page }) => {
      await page.getByTestId("owner-customer-release").click();
      await page.getByTestId("customer-release-rider").click();
      await page.getByTestId("select-option-").filter({ visible: true }).click();
      await page.getByTestId("customer-release-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-release-submit")).toBeHidden();
    },
  },
  {
    name: "approve customer says saved offline without the approved toast",
    fns: ["approve_customer"],
    mock: (supa) => {
      mockDetail(supa);
      supa.rpc("get_customer", { fixture: "customers/detail", transform: (body) => ({ ...body, status: "pending" }) });
    },
    open: async ({ page }) => {
      await page.goto(`/owner/customers/${TERESITA}`);
      await expect(page.getByTestId("customer-approve")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("customer-approve").click();
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page, supa }) => {
      await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
      await expect(page.getByTestId("customer-approve")).toBeVisible();
      expect(supa.calls("get_customer")).toHaveLength(1);
    },
  },
  {
    name: "deposit waiver says saved offline without the saved toast",
    fns: ["set_customer_deposit_waiver"],
    mock: mockDetail,
    open: openDetail,
    act: async ({ page }) => {
      await page.getByTestId("customer-waive-toggle").click();
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page, supa }) => {
      await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
      await expect(page.getByTestId("customer-deposit-text")).toHaveText("Deposit: Charged per borrowed container");
      expect(supa.calls("get_customer")).toHaveLength(1);
    },
  },
  {
    name: "customer type change says saved offline and reverts the control",
    fns: ["set_customer_type"],
    mock: mockAccount,
    open: openAccount,
    act: async ({ page }) => {
      await page.getByTestId("customer-type").getByTestId("segmented-control-wholesale").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-type").getByTestId("segmented-control-retail")).toHaveAttribute("aria-checked", "true");
      await expect(page.getByTestId("customer-type").getByTestId("segmented-control-wholesale")).toHaveAttribute("aria-checked", "false");
    },
  },
  {
    name: "special price removal says saved offline and keeps the row",
    fns: ["remove_customer_price"],
    mock: mockAccount,
    open: openAccount,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${SLIM_REFILL}`), "remove");
      await page.getByTestId("confirm-dialog-confirm").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
      await expect(page.getByTestId(`customer-price-${SLIM_REFILL}`)).toBeVisible();
    },
  },
  {
    name: "customer price closes and says saved offline",
    fns: ["set_customer_price"],
    mock: mockAccount,
    open: async (ctx) => {
      await openAccount(ctx);
      await warmSheet({ page: ctx.page, opener: "customer-price-add", ready: "customer-price-save" });
    },
    act: async ({ page }) => {
      await page.getByTestId("customer-price-add").click();
      await page.getByTestId("customer-price-product").click();
      await page.getByTestId(`select-option-${ROUND_REFILL}`).click();
      await page.getByTestId("customer-price-amount").fill("33");
      await page.getByTestId("customer-price-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("customer-price-save")).toBeHidden();
    },
  },
];
