import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";

const CUSTOMER_ID = "00000000-0000-4000-8000-000300000015";
const PENDING_ROW = "data-table-row-cea12c0f-527e-4e97-8c48-68b26ada25bc";
const OVERDUE_AGING_ROW = "data-table-row-00000000-0000-4000-8000-000300000002";
const CURRENT_AGING_ROW = "data-table-row-00000000-0000-4000-8000-000300000014";
const TERESITA_ROW = `data-table-row-${CUSTOMER_ID}`;

function mockHistory(supa: TSupabaseMock) {
  supa.rpc("list_deliveries", "delivery/customer");
  supa.rpc("list_payments", "payment/customer");
  supa.rpc("list_deposits", "deposit/customer");
  supa.rpc("list_movements", "containers/movements-customer");
  supa.rpc("list_customer_ownerships", "customers/ownerships");
  supa.rpc("get_customer_pricing", "customers/pricing-detail");
  supa.rpc("list_attachments", "attachments/customer-detail");
}

function mockDetail(supa: TSupabaseMock) {
  supa.rpc("get_customer", "customers/detail");
  mockHistory(supa);
}

test.describe("Owner customers", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_employee_options", "employees/rider-options");
  });

  test("lists customers with status, rider, deposit, credit and aging", async ({ page, supa }) => {
    supa.rpc("list_customers", "customers/list");

    await page.goto("/owner/customers");

    await expect(page.getByTestId("panel-count")).toHaveText("16 records");

    const pending = page.getByTestId(PENDING_ROW);

    await expect(pending).toContainText("Estrella Manalo");
    await expect(pending).toContainText("09171234567 · 22 Sampaguita St., Brgy. San Juan, Taytay, Rizal");
    await expect(pending.getByTestId("cell-cea12c0f-527e-4e97-8c48-68b26ada25bc-status")).toHaveText("Pending");
    await expect(pending.getByTestId("cell-cea12c0f-527e-4e97-8c48-68b26ada25bc-rider")).toHaveText("Open");

    const teresita = page.getByTestId(TERESITA_ROW);

    await expect(teresita.getByTestId(`cell-${CUSTOMER_ID}-status`)).toHaveText("—");
    await expect(teresita.getByTestId(`cell-${CUSTOMER_ID}-rider`)).toHaveText("Mario Cruz");
    await expect(teresita.getByTestId(`cell-${CUSTOMER_ID}-depositOnFile`)).toHaveText("₱600.00");
    await expect(teresita.getByTestId(`cell-${CUSTOMER_ID}-creditBalance`)).toHaveText("-₱100.00");
    await expect(page.getByTestId(`${OVERDUE_AGING_ROW}`).getByTestId("cell-00000000-0000-4000-8000-000300000002-agingBucket")).toHaveText("7 days");
    await expect(page.getByTestId(`${CURRENT_AGING_ROW}`).getByTestId("cell-00000000-0000-4000-8000-000300000014-agingBucket")).toHaveText("Current");
  });

  test("searching asks for that text and clearing it asks for everyone again", async ({ page, supa }) => {
    supa.rpc("list_customers", "customers/list");
    supa.rpc("list_customers", { fixture: "customers/search", when: hasQuery({ q: "Manalo" }) });

    await page.goto("/owner/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await page.getByTestId("customers-search").fill("Manalo");

    await expect(page.getByTestId("panel-count")).toHaveText("2 records");
    await expect(page.getByTestId(PENDING_ROW)).toBeVisible();
    await expect(page.getByTestId(TERESITA_ROW)).toHaveCount(0);
    expect(supa.calls("list_customers").at(-1)).toEqual({ query: { q: "Manalo", show: "all", page: 1 } });

    await page.getByTestId("customers-search").fill("");

    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
  });

  test("filtering by status asks for pending customers", async ({ page, supa }) => {
    supa.rpc("list_customers", "customers/list");
    supa.rpc("list_customers", { fixture: "customers/pending", when: hasQuery({ show: "pending" }) });

    await page.goto("/owner/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await page.getByTestId("filter-chip-show").click();
    await page.getByTestId("filter-panel-show").getByTestId("segmented-control-pending").click();

    await expect(page).toHaveURL(/show=pending/);
    await expect(page.getByTestId("filter-chip-show")).toContainText("Pending");
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");
    await expect(page.getByTestId(PENDING_ROW)).toBeVisible();
    await expect(page.getByTestId(TERESITA_ROW)).toHaveCount(0);
    expect(supa.calls("list_customers").at(-1)).toEqual({ query: { show: "pending", page: 1 } });
  });

  test("no customers match shows the empty state", async ({ page, supa }) => {
    supa.rpc("list_customers", { fixture: "customers/list", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto("/owner/customers");

    await expect(page.getByTestId("empty-state-title")).toHaveText("No customers match your filters");
  });

  test("adding a customer needs the required fields, sends them, and refreshes the list", async ({ page, supa }) => {
    supa.rpc("list_customers", "customers/list");
    supa.rpc("create_customer", "customers/create");

    await page.goto("/owner/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await page.getByTestId("customers-add").click();

    await expect(page.getByTestId("customer-add-block-reason")).toHaveText("Enter first name, last name, phone and address.");
    await expect(page.getByTestId("customer-add-submit")).toBeDisabled();
    await page.getByTestId("customer-add-first-name").fill("Test");
    await page.getByTestId("customer-add-last-name").fill("Customer");
    await page.getByTestId("customer-add-phone").fill("09175550101");
    await page.getByTestId("customer-add-address").fill("   ");
    await expect(page.getByTestId("customer-add-submit")).toBeDisabled();
    await page.getByTestId("customer-add-address").fill("1 Test St., Taytay, Rizal");
    await expect(page.getByTestId("customer-add-block-reason")).toBeHidden();
    await page.getByTestId("customer-add-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Customer saved");
    await expect(page.getByTestId("customer-add-first-name")).toBeHidden();

    expect(supa.calls("create_customer")).toEqual([
      { body: { firstName: "Test", lastName: "Customer", phone: "09175550101", address: "1 Test St., Taytay, Rizal" } },
    ]);

    expect(supa.calls("list_customers")).toHaveLength(2);
  });

  test("a phone number already on file shows the error, keeps the form, and links to that customer", async ({ page, supa, qaGuard }) => {
    supa.rpc("list_customers", "customers/list");
    supa.rpc("create_customer", "customers/create-duplicate-phone");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/create_customer/ });

    await page.goto("/owner/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await page.getByTestId("customers-add").click();
    await page.getByTestId("customer-add-first-name").fill("Test");
    await page.getByTestId("customer-add-last-name").fill("Customer");
    await page.getByTestId("customer-add-phone").fill("09170000015");
    await page.getByTestId("customer-add-address").fill("1 Test St., Taytay, Rizal");
    await page.getByTestId("customer-add-submit").click();

    await expect(page.getByTestId("field-error")).toHaveText("A customer with this phone number already exists.");
    await expect(page.getByTestId("customer-add-view-duplicate")).toHaveAttribute("href", `/owner/customers/${CUSTOMER_ID}`);
    await expect(page.getByTestId("customer-add-phone")).toHaveValue("09170000015");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("opening a customer from the list shows the account", async ({ page, supa }) => {
    supa.rpc("list_customers", "customers/list");
    mockDetail(supa);

    await page.goto("/owner/customers");
    await expect(page.getByTestId("panel-count")).toHaveText("16 records");
    await page.getByTestId(`row-open-${CUSTOMER_ID}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/customers/${CUSTOMER_ID}$`));
    await expect(page.getByTestId("page-header-title")).toHaveText("Teresita Navarro");
  });
});

test.describe("Owner customer detail", () => {
  test("shows the account, credit and deposit settings", async ({ page, supa }) => {
    mockDetail(supa);

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);

    await expect(page.getByTestId("page-header-title")).toHaveText("Teresita Navarro");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("09170000015 · 17 Adelfa St., Brgy. Poblacion, Cainta, Rizal · Mario Cruz");
    await expect(page.getByTestId("customer-containers-held")).toContainText("3");
    await expect(page.getByTestId("customer-deposit-on-file")).toContainText("₱600.00");
    await expect(page.getByTestId("customer-credit-balance")).toContainText("-₱100.00");
    await expect(page.getByTestId("customer-next-due")).toContainText("Not set");
    await expect(page.getByTestId("customer-credit-text")).toHaveText("Credit: Not enabled");
    await expect(page.getByTestId("customer-deposit-text")).toHaveText("Deposit: Charged per borrowed container");
    await expect(page.getByTestId("customer-credit-open")).toHaveText("Enable credit");
    await expect(page.getByTestId("customer-waive-toggle")).toHaveText("Waive deposit");
    await expect(page.getByTestId("customer-approve")).toHaveCount(0);
  });

  test("shows every history section from the account", async ({ page, supa }) => {
    mockDetail(supa);

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);

    await expect(page.getByTestId("panel-count")).toHaveText(["20 records", "1 record", "2 records", "55 records", "2 records"]);

    const delivery = "00000000-0000-4000-8000-001300000286";

    await expect(page.getByTestId(`cell-${delivery}-products`)).toHaveText("1 × Round Container Refill");
    await expect(page.getByTestId(`cell-${delivery}-rider`)).toHaveText("Mario Cruz");
    await expect(page.getByTestId(`cell-${delivery}-amount`)).toHaveText("₱35.00");
    await expect(page.getByTestId(`cell-${delivery}-payment`)).toHaveText("Cash");
    await expect(page.getByTestId(`cell-${delivery}-status`)).toHaveText("Delivered");

    const payment = "00000000-0000-4000-8000-001600000042";

    await expect(page.getByTestId(`cell-${payment}-amount`)).toHaveText("₱100.00");
    await expect(page.getByTestId(`cell-${payment}-method`)).toHaveText("Cash");
    await expect(page.getByTestId(`cell-${payment}-by`)).toHaveText("Mario Cruz");
    await expect(page.getByTestId(`cell-${payment}-status`)).toHaveText("Paid");

    const deposit = "f1c0c515-1749-47ac-8f49-b654ffc7b500";

    await expect(page.getByTestId(`cell-${deposit}-container`)).toHaveText("Round");
    await expect(page.getByTestId(`cell-${deposit}-qty`)).toHaveText("1");
    await expect(page.getByTestId(`cell-${deposit}-amount`)).toHaveText("₱200.00");

    const movement = "745280b1-ff41-45c2-b51f-16f97b91f4e4";

    await expect(page.getByTestId(`cell-${movement}-type`)).toHaveText("To customer");
    await expect(page.getByTestId(`cell-${movement}-container`)).toHaveText("Round (full)");
    await expect(page.getByTestId(`cell-${movement}-route`)).toHaveText("Mario Cruz → Teresita Navarro");

    const ownership = "371f9b33-1fd9-479c-88be-e7be02a7bc76";

    await expect(page.getByTestId(`cell-${ownership}-rider`)).toHaveText("Mario Cruz");
    await expect(page.getByTestId(`cell-${ownership}-by`)).toHaveText("Mario Cruz");
  });

  test("a customer that does not exist shows not found", async ({ page, supa, qaGuard }) => {
    supa.rpc("get_customer", "customers/detail-not-found");
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/get_customer/ });

    await page.goto("/owner/customers/00000000-0000-4000-8000-00000000dead");

    await expect(page.getByTestId("empty-state-title")).toHaveText("Customer not found");
  });

  test("waiving the deposit sends the waiver and shows it", async ({ page, supa }) => {
    mockDetail(supa);
    supa.rpc("set_customer_deposit_waiver", "customers/waive-deposit");

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);
    await expect(page.getByTestId("customer-deposit-text")).toHaveText("Deposit: Charged per borrowed container");
    await page.getByTestId("customer-waive-toggle").click();
    supa.rpc("get_customer", { fixture: "customers/detail", transform: (body) => ({ ...body, depositWaived: true }) });
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Deposit waiver saved");
    await expect(page.getByTestId("customer-deposit-text")).toHaveText("Deposit: Waived");
    await expect(page.getByTestId("customer-waive-toggle")).toHaveText("Un-waive deposit");
    expect(supa.calls("set_customer_deposit_waiver")).toEqual([{ id: CUSTOMER_ID, body: { waived: true } }]);
  });

  test("cancelling the waiver confirmation sends nothing", async ({ page, supa }) => {
    mockDetail(supa);

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);
    await page.getByTestId("customer-waive-toggle").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("customer-deposit-text")).toHaveText("Deposit: Charged per borrowed container");
    expect(supa.calls("set_customer_deposit_waiver")).toEqual([]);
  });

  test("enabling credit with a limit sends it and shows the new limit", async ({ page, supa }) => {
    mockDetail(supa);
    supa.rpc("set_customer_credit", "customers/set-credit");

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);
    await expect(page.getByTestId("customer-credit-text")).toHaveText("Credit: Not enabled");
    await page.getByTestId("customer-credit-open").click();

    await expect(page.getByTestId("customer-credit-submit")).toBeDisabled();
    await page.getByTestId("segmented-control-enabled").click();
    await page.getByTestId("customer-credit-limit").fill("1000");

    supa.rpc("get_customer", {
      fixture: "customers/detail",
      transform: (body) => ({ ...body, creditEnabled: true, creditLimit: 100000, creditLimitOverride: 100000 }),
    });

    await page.getByTestId("customer-credit-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Credit settings saved");
    await expect(page.getByTestId("customer-credit-text")).toHaveText("Credit: Enabled, limit ₱1,000.00");
    await expect(page.getByTestId("customer-credit-open")).toHaveText("Change credit limit");
    expect(supa.calls("set_customer_credit")).toEqual([{ id: CUSTOMER_ID, body: { enabled: true, limitOverride: 100000 } }]);
  });

  test("a pending customer can be approved from the detail", async ({ page, supa }) => {
    mockHistory(supa);
    supa.rpc("get_customer", { fixture: "customers/detail", transform: (body) => ({ ...body, status: "pending" }) });
    supa.rpc("approve_customer", "approvals/approve-customer");

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);
    await page.getByTestId("customer-approve").click();
    supa.rpc("get_customer", "customers/detail");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Customer approved");
    await expect(page.getByTestId("customer-approve")).toHaveCount(0);
    expect(supa.calls("approve_customer")).toEqual([{ id: CUSTOMER_ID }]);
  });
});
