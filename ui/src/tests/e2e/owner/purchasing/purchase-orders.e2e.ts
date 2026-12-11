import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test } from "../../support/test.ts";
import { hasQuery } from "../../support/query.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";

const AQUAPACK = "00000000-0000-4000-8000-003600000001";

const FILTERWORKS = "00000000-0000-4000-8000-003600000002";

const DRAFT_PO = "00000000-0000-4000-8000-003700000002";

const CAP = "00000000-0000-4000-8000-000500000001";

const ROUND_CONTAINER = "00000000-0000-4000-8000-000400000003";

const EXPECTED_TEXT: Record<string, string> = {
  "00000000-0000-4000-8000-003700000001": "3 Nov 2026",
  "00000000-0000-4000-8000-003700000002": "10 Nov 2026",
  "00000000-0000-4000-8000-003700000003": "1 Nov 2026",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  ordered: "Ordered",
  partly_received: "Partly received",
  received: "Received",
  cancelled: "Cancelled",
};

test.describe("Owner purchase orders list", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_supplier_options", "suppliers/options");
    supa.rpc("list_products", "products/list");
    supa.rpc("list_consumables", "consumables/list");
  });

  test("lists the purchase orders with supplier, status, expected date and total", async ({ page, supa }) => {
    supa.rpc("list_purchase_orders", "purchase-orders/list");

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();

    const { items, total } = supa.fixture("list_purchase_orders", "purchase-orders/list");

    expect(items.length).toBeGreaterThan(0);
    await expect(page.getByTestId("panel-count")).toHaveText(`${total} ${total === 1 ? "record" : "records"}`);

    for (const order of items) {
      await expect(page.getByTestId(`cell-${order.id}-number`)).toHaveText(order.number);
      await expect(page.getByTestId(`cell-${order.id}-supplierName`)).toHaveText(order.supplierName);
      await expect(page.getByTestId(`cell-${order.id}-status`)).toHaveText(STATUS_LABEL[order.status] ?? "");
      await expect(page.getByTestId(`cell-${order.id}-expectedOn`)).toHaveText(EXPECTED_TEXT[order.id] ?? "—");
      await expect(page.getByTestId(`cell-${order.id}-total`)).toHaveText(formatMoney(order.total));
    }

    expect(supa.calls("list_purchase_orders")).toEqual([{ query: { page: 1 } }]);
  });

  test("filtering by status asks for those orders", async ({ page, supa }) => {
    supa.rpc("list_purchase_orders", "purchase-orders/list");
    supa.rpc("list_purchase_orders", { fixture: "purchase-orders/list-ordered", when: hasQuery({ status: "ordered" }) });

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("filter-chip-status").click();
    await page.getByTestId("filter-panel-status").getByTestId("segmented-control-ordered").click();

    await expect(page).toHaveURL(/status=ordered/);
    await expect(page.getByTestId("filter-chip-status")).toContainText("Ordered");
    await expect(page.getByTestId("panel-count")).toHaveText("1 record");

    const { items, total } = supa.fixture("list_purchase_orders", "purchase-orders/list-ordered");

    expect(items.every(({ status }) => status === "ordered")).toBe(true);
    await expect(page.getByTestId("panel-count")).toHaveText(`${total} ${total === 1 ? "record" : "records"}`);
    await expect(page.getByTestId(`cell-${items[0]?.id}-status`)).toHaveText("Ordered");
    expect(supa.calls("list_purchase_orders").at(-1)).toEqual({ query: { status: "ordered", page: 1 } });

    await page.getByTestId("filter-chip-clear-status").click();
    await expect(page).not.toHaveURL(/status=/);
    expect(supa.calls("list_purchase_orders").at(-1)).toEqual({ query: { page: 1 } });
  });

  test("filtering by supplier asks for that supplier's orders", async ({ page, supa }) => {
    supa.rpc("list_purchase_orders", "purchase-orders/list");
    supa.rpc("list_purchase_orders", { fixture: "purchase-orders/list-supplier", when: hasQuery({ supplierId: AQUAPACK }) });

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("filter-chip-supplier").click();
    await page.getByTestId("purchase-orders-supplier-filter").click();
    await page.getByTestId(`select-option-${AQUAPACK}`).filter({ visible: true }).click();

    await expect(page.getByTestId("panel-count")).toHaveText("2 records");

    const supplier = supa.fixture("list_supplier_options", "suppliers/options").find(({ id }) => id === AQUAPACK);
    const { items } = supa.fixture("list_purchase_orders", "purchase-orders/list-supplier");

    await expect(page.getByTestId("filter-chip-supplier")).toContainText(supplier?.name ?? "");
    expect(items.every(({ supplierId }) => supplierId === AQUAPACK)).toBe(true);
    await expect(page.getByTestId(`cell-${items[0]?.id}-supplierName`)).toHaveText(supplier?.name ?? "");
    expect(supa.calls("list_purchase_orders").at(-1)).toEqual({ query: { supplierId: AQUAPACK, page: 1 } });
  });

  test("shows the empty state when nothing matches", async ({ page, supa }) => {
    supa.rpc("list_purchase_orders", { fixture: "purchase-orders/list", transform: (body) => ({ ...body, items: [], total: 0 }) });

    await page.goto("/owner/inventory/purchase-orders");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No purchase orders match your filters");
    await expect(page.getByTestId("purchase-orders-new")).toBeVisible();
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/list_purchase_orders/ });
    supa.rpc("list_purchase_orders", SERVER_ERROR);

    await page.goto("/owner/inventory/purchase-orders");

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("list_purchase_orders", "purchase-orders/list");
    await page.getByTestId("data-table-retry").click();

    const [first] = supa.fixture("list_purchase_orders", "purchase-orders/list").items;

    await expect(page.getByTestId(`cell-${first?.id}-number`)).toHaveText(first?.number ?? "");
    expect(supa.calls("list_purchase_orders")).toHaveLength(2);
  });

  test("opening a row goes to the purchase order", async ({ page, supa }) => {
    supa.rpc("list_purchase_orders", "purchase-orders/list");
    supa.rpc("get_purchase_order", "purchase-orders/detail-draft");
    supa.rpc("list_attachments", "attachments/list-purchase-order");

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toHaveText("3 records");

    const draft = supa.fixture("list_purchase_orders", "purchase-orders/list").items.find(({ id }) => id === DRAFT_PO);

    expect(draft).toBeDefined();
    await page.getByTestId(`row-open-${DRAFT_PO}`).click();

    await expect(page).toHaveURL(new RegExp(`/owner/inventory/purchase-orders/${DRAFT_PO}$`));
    await expect(page.getByTestId("page-header-title")).toHaveText(draft?.number ?? "");
    expect(supa.calls("get_purchase_order")).toEqual([{ id: DRAFT_PO }]);
  });
});

test.describe("Owner purchase order form", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_supplier_options", "suppliers/options");
    supa.rpc("list_products", "products/list");
    supa.rpc("list_consumables", "consumables/list");
    supa.rpc("list_purchase_orders", "purchase-orders/list");
  });

  test("builds an order from a product and a consumable line, saves it and opens it", async ({ page, supa }) => {
    supa.rpc("create_purchase_order", "purchase-orders/create-owner");
    supa.rpc("get_purchase_order", { status: 200, body: supa.fixture("get_purchase_order", "purchase-orders/create-owner") });
    supa.rpc("list_attachments", "attachments/list-purchase-order");

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("purchase-orders-new").click();

    await expect(page.getByTestId("purchase-order-form-submit")).toBeDisabled();
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveText("Pick a supplier.");
    await expect(page.getByTestId("purchase-order-form-total")).toHaveText("₱0.00");

    await page.getByTestId("purchase-order-form-supplier").click();
    await page.getByTestId(`select-option-${AQUAPACK}`).filter({ visible: true }).click();
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveText("Every line needs an item, a quantity and a unit cost.");

    await page.getByTestId("purchase-order-form-line-1-item").click();
    await page.getByTestId(`select-option-consumable:${CAP}`).filter({ visible: true }).click();
    await page.getByTestId("purchase-order-form-line-1-qty").fill("10");
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveText("Every line needs an item, a quantity and a unit cost.");
    await page.getByTestId("purchase-order-form-line-1-unit-cost").fill("3");
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveCount(0);
    await expect(page.getByTestId("purchase-order-form-total")).toHaveText("₱30.00");

    await page.getByTestId("purchase-order-form-add-line").click();
    await page.getByTestId("purchase-order-form-line-2-item").click();
    await page.getByTestId(`select-option-product:${ROUND_CONTAINER}`).filter({ visible: true }).click();
    await page.getByTestId("purchase-order-form-line-2-qty").fill("5");
    await page.getByTestId("purchase-order-form-line-2-unit-cost").fill("180");
    await expect(page.getByTestId("purchase-order-form-total")).toHaveText("₱930.00");

    await page.getByTestId("purchase-order-form-expected-on").fill("2026-12-20");
    await page.getByTestId("purchase-order-form-notes").fill("[TEST] e2e restock");
    await expect(page.getByTestId("purchase-order-form-submit")).toBeEnabled();
    await page.getByTestId("purchase-order-form-submit").click();

    const created = supa.fixture("create_purchase_order", "purchase-orders/create-owner");

    await expect(page).toHaveURL(new RegExp(`/owner/inventory/purchase-orders/${created.id}$`));
    await expect(page.getByTestId("page-header-title")).toHaveText(created.number);

    expect(supa.calls("create_purchase_order")).toEqual([
      {
        body: {
          supplierId: AQUAPACK,
          expectedOn: "2026-12-20",
          notes: "[TEST] e2e restock",
          lines: [
            { consumableId: CAP, qty: 10, unitCost: 300 },
            { productId: ROUND_CONTAINER, qty: 5, unitCost: 18000 },
          ],
        },
      },
    ]);
  });

  test("removing every line asks for at least one, and a quantity of zero blocks the save", async ({ page }) => {
    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("purchase-orders-new").click();
    await page.getByTestId("purchase-order-form-supplier").click();
    await page.getByTestId(`select-option-${AQUAPACK}`).filter({ visible: true }).click();

    await page.getByTestId("purchase-order-form-line-1-item").click();
    await page.getByTestId(`select-option-consumable:${CAP}`).filter({ visible: true }).click();
    await page.getByTestId("purchase-order-form-line-1-qty").fill("0");
    await page.getByTestId("purchase-order-form-line-1-unit-cost").fill("3");
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveText("Every line needs an item, a quantity and a unit cost.");
    await expect(page.getByTestId("purchase-order-form-submit")).toBeDisabled();

    await page.getByTestId("purchase-order-form-line-1-remove").click();

    await expect(page.getByTestId("purchase-order-form-line-1")).toHaveCount(0);
    await expect(page.getByTestId("purchase-order-form-block-reason")).toHaveText("Add at least one line.");
    await expect(page.getByTestId("purchase-order-form-submit")).toBeDisabled();
  });

  test("a rejected save keeps the sheet open with the typed lines and shows the error", async ({ page, supa, qaGuard }) => {
    supa.rpc("create_purchase_order", "purchase-orders/create-qty-too-small-owner");
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/create_purchase_order/ });

    await page.goto("/owner/inventory/purchase-orders");
    await expect(page.getByTestId("panel-count")).toBeVisible();
    await page.getByTestId("purchase-orders-new").click();
    await page.getByTestId("purchase-order-form-supplier").click();
    await page.getByTestId(`select-option-${AQUAPACK}`).filter({ visible: true }).click();
    await page.getByTestId("purchase-order-form-line-1-item").click();
    await page.getByTestId(`select-option-consumable:${CAP}`).filter({ visible: true }).click();
    await page.getByTestId("purchase-order-form-line-1-qty").fill("0.0004");
    await page.getByTestId("purchase-order-form-line-1-unit-cost").fill("3");
    await page.getByTestId("purchase-order-form-submit").click();

    await expect(page.getByTestId("purchase-order-form-error")).toHaveText("Some fields are invalid.");
    await expect(page.getByTestId("purchase-order-form-line-1-qty")).toHaveValue("0.0004");
    await expect(page.getByTestId("purchase-order-form-line-1-unit-cost")).toHaveValue("3");
    await expect(page.getByTestId("purchase-order-form-submit")).toBeEnabled();
    await expect(page).toHaveURL(/\/owner\/inventory\/purchase-orders$/);
  });
});

test.describe("Owner purchase order edit", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("list_supplier_options", "suppliers/options");
    supa.rpc("list_products", "products/list");
    supa.rpc("list_consumables", "consumables/list");
    supa.rpc("get_purchase_order", "purchase-orders/detail-draft");
    supa.rpc("list_attachments", "attachments/list-purchase-order");
  });

  test("a draft order opens prefilled, and saving sends the edited lines and reloads it", async ({ page, supa }) => {
    supa.rpc("update_purchase_order", "purchase-orders/update-owner");

    await page.goto(`/owner/inventory/purchase-orders/${DRAFT_PO}`);
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");

    const draft = supa.fixture("get_purchase_order", "purchase-orders/detail-draft");

    expect(draft.lines).toHaveLength(2);
    await page.getByTestId("purchase-order-edit").click();

    await expect(page.getByTestId("purchase-order-form-supplier")).toHaveText(draft.supplierName);
    await expect(page.getByTestId("purchase-order-form-expected-on")).toHaveValue(draft.expectedOn ?? "");
    await expect(page.getByTestId("purchase-order-form-notes")).toHaveValue(draft.notes ?? "");
    await expect(page.getByTestId("purchase-order-form-line-1-item")).toHaveText("Sediment filter (pc)");
    await expect(page.getByTestId("purchase-order-form-line-1-qty")).toHaveValue(String(draft.lines[0]?.qty));
    await expect(page.getByTestId("purchase-order-form-line-1-unit-cost")).toHaveValue(String((draft.lines[0]?.unitCost ?? 0) / 100));
    await expect(page.getByTestId("purchase-order-form-line-2-item")).toHaveText("Carbon filter (pc)");
    await expect(page.getByTestId("purchase-order-form-total")).toHaveText(formatMoney(draft.total));

    await page.getByTestId("purchase-order-form-expected-on").fill("2026-12-31");
    await page.getByTestId("purchase-order-form-notes").fill("Quarterly filter replacement, revised");
    await page.getByTestId("purchase-order-form-line-1-qty").fill("6");
    await page.getByTestId("purchase-order-form-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Saved");

    expect(supa.calls("update_purchase_order")).toEqual([
      {
        id: DRAFT_PO,
        body: {
          supplierId: FILTERWORKS,
          expectedOn: "2026-12-31",
          notes: "Quarterly filter replacement, revised",
          lines: [
            { consumableId: draft.lines[0]?.consumableId, qty: 6, unitCost: draft.lines[0]?.unitCost },
            { consumableId: draft.lines[1]?.consumableId, qty: draft.lines[1]?.qty, unitCost: draft.lines[1]?.unitCost },
          ],
        },
      },
    ]);

    await expect.poll(() => supa.calls("get_purchase_order").length).toBe(2);
  });
});
