import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { runRowAction } from "../../support/rowActions.ts";

const CUSTOMER_ID = "00000000-0000-4000-8000-000300000015";

const PAYMENT_ID = "00000000-0000-4000-8000-001600000042";

function mockCustomer(supa: TSupabaseMock) {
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

test.describe("Owner supplier attachments", () => {
  test("the row menu opens the supplier's attachments in a sheet, one record per opening", async ({ page, supa }) => {
    supa.rpc("list_suppliers", "suppliers/list");
    supa.rpc("list_attachments", "attachments/list-supplier");

    await page.goto("/owner/inventory/suppliers");

    const [first, second] = supa.fixture("list_suppliers", "suppliers/list").items;

    expect(first).toBeDefined();
    expect(second).toBeDefined();

    await runRowAction(page.getByTestId(`data-table-row-${first?.id}`), "attachments");

    await expect(page.getByTestId("bottom-sheet-title").filter({ visible: true })).toHaveText(`${first?.name} attachments`);
    await expect(page.getByTestId("attachment-panel").getByTestId("empty-state-title")).toHaveText("No attachments yet");
    await expect(page.getByTestId("attachment-panel-choose-file")).toBeVisible();
    expect(supa.calls("list_attachments")).toEqual([{ query: { recordType: "supplier", recordId: first?.id } }]);

    await page.getByTestId("bottom-sheet-close").filter({ visible: true }).click();
    await expect(page.getByTestId("attachment-panel")).toHaveCount(0);

    await runRowAction(page.getByTestId(`data-table-row-${second?.id}`), "attachments");

    await expect(page.getByTestId("bottom-sheet-title").filter({ visible: true })).toHaveText(`${second?.name} attachments`);
    await expect.poll(() => supa.calls("list_attachments").length).toBe(2);
    expect(supa.calls("list_attachments").at(-1)).toEqual({ query: { recordType: "supplier", recordId: second?.id } });
  });
});

test.describe("Owner customer attachments", () => {
  test("the customer detail lists the customer's attachments inline", async ({ page, supa }) => {
    mockCustomer(supa);

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);

    await expect(page.getByTestId("attachment-panel")).toBeVisible();
    await expect(page.getByTestId("attachment-panel").getByTestId("empty-state-title")).toHaveText("No attachments yet");
    await expect(page.getByTestId("attachment-panel-take-photo")).toBeVisible();
    expect(supa.calls("list_attachments")).toEqual([{ query: { recordType: "customer", recordId: CUSTOMER_ID } }]);
  });

  test("a payment's row menu opens that payment's attachments", async ({ page, supa }) => {
    mockCustomer(supa);

    await page.goto(`/owner/customers/${CUSTOMER_ID}`);
    await expect(page.getByTestId(`cell-${PAYMENT_ID}-amount`)).toBeVisible();

    await runRowAction(page.getByTestId(`data-table-row-${PAYMENT_ID}`), "attachments");

    await expect(page.getByTestId("bottom-sheet-title").filter({ visible: true })).toContainText("attachments");
    await expect.poll(() => supa.calls("list_attachments").length).toBe(2);
    expect(supa.calls("list_attachments").at(-1)).toEqual({ query: { recordType: "payment", recordId: PAYMENT_ID } });
  });
});
