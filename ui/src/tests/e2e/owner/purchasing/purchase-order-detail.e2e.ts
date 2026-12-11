import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { expect, test, type TSupabaseMock } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../back-office/errors.ts";

const ORDERED_PO = "00000000-0000-4000-8000-003700000001";

const DRAFT_PO = "00000000-0000-4000-8000-003700000002";

const CANCELLED_PO = "00000000-0000-4000-8000-003700000003";

const CAP_LINE = "00000000-0000-4000-8000-003800000001";

const SEAL_LINE = "00000000-0000-4000-8000-003800000002";

const CONTAINER_LINE = "00000000-0000-4000-8000-003800000003";

const ACTIONS = ["edit", "send", "receive", "close", "cancel"] as const;

async function expectActions(page: import("@playwright/test").Page, visible: readonly (typeof ACTIONS)[number][]) {
  for (const action of ACTIONS) {
    await expect(page.getByTestId(`purchase-order-${action}`)).toHaveCount(visible.includes(action) ? 1 : 0);
  }
}

function showAfterWrite(supa: TSupabaseMock, writeFixture: string) {
  supa.rpc("get_purchase_order", { status: 200, body: supa.fixture("get_purchase_order", writeFixture) });
}

function mockPage(supa: TSupabaseMock, detail: string) {
  if (detail.endsWith("-owner")) {
    showAfterWrite(supa, detail);
  } else {
    supa.rpc("get_purchase_order", detail);
  }

  supa.rpc("list_attachments", "attachments/list-purchase-order");
  supa.rpc("list_supplier_options", "suppliers/options");
  supa.rpc("list_products", "products/list");
  supa.rpc("list_consumables", "consumables/list");
}

test.describe("Owner purchase order detail", () => {
  test("an ordered order shows its summary, lines and totals, with Receive and Cancel", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");

    const order = supa.fixture("get_purchase_order", "purchase-orders/detail-ordered");

    await expect(page.getByTestId("page-header-title")).toHaveText(order.number);
    await expect(page.getByTestId("page-header-subtitle")).toHaveText(order.supplierName);
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");

    const summary = page.getByTestId("purchase-order-summary");

    expect(order.expectedOn).toBe("2026-11-03");
    expect(order.orderedAt).toBe("2026-10-25T16:00:00.000Z");
    await expect(summary).toContainText("3 Nov 2026");
    await expect(summary).toContainText("26 Oct 2026");
    await expect(summary).toContainText(order.createdByName);
    await expect(summary).toContainText(formatMoney(order.receivedTotal));
    await expect(summary).toContainText(order.notes ?? "");

    for (const line of order.lines) {
      await expect(page.getByTestId(`cell-${line.id}-itemName`)).toContainText(line.itemName);
      await expect(page.getByTestId(`cell-${line.id}-qty`)).toHaveText(`${line.qty} ${line.unit}`);
      await expect(page.getByTestId(`cell-${line.id}-receivedQty`)).toHaveText(`${line.receivedQty} ${line.unit}`);
      await expect(page.getByTestId(`cell-${line.id}-remainingQty`)).toHaveText(`${line.remainingQty} ${line.unit}`);
      await expect(page.getByTestId(`cell-${line.id}-unitCost`)).toHaveText(formatMoney(line.unitCost));
      await expect(page.getByTestId(`cell-${line.id}-lineTotal`)).toHaveText(formatMoney(line.lineTotal));
    }

    await expect(page.getByTestId("purchase-order-total")).toHaveText(formatMoney(order.total));
    await expect(page.getByTestId("empty-state-title").filter({ hasText: "Nothing received yet" })).toBeVisible();
    await expectActions(page, ["receive", "cancel"]);
    expect(supa.calls("get_purchase_order")).toEqual([{ id: ORDERED_PO }]);
  });

  test("a draft order offers Edit, Send and Cancel but not Receive", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-draft");

    await page.goto(`/owner/inventory/purchase-orders/${DRAFT_PO}`);

    await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");
    await expectActions(page, ["edit", "send", "cancel"]);
  });

  test("a cancelled order offers no action", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-cancelled");

    await page.goto(`/owner/inventory/purchase-orders/${CANCELLED_PO}`);

    await expect(page.getByTestId("purchase-order-status")).toHaveText("Cancelled");
    await expectActions(page, []);
  });

  test("a partly received order shows its receipt and offers Receive, Close and Cancel is gone", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/receive-partial-owner");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);

    const order = supa.fixture("get_purchase_order", "purchase-orders/receive-partial-owner");
    const [receipt] = order.receipts;

    expect(receipt).toBeDefined();
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Partly received");
    await expectActions(page, ["receive", "close"]);

    const receiptCard = page.getByTestId(`purchase-order-receipt-${receipt?.id}`);

    await expect(receiptCard).toContainText(receipt?.receivedByName ?? "");
    await expect(receiptCard).toContainText(receipt?.notes ?? "");

    for (const line of receipt?.lines ?? []) {
      await expect(receiptCard).toContainText(`${line.itemName} × ${line.qty}`);
      await expect(receiptCard).toContainText(formatMoney(line.total));
    }

    const capLine = order.lines.find(({ id }) => id === CAP_LINE);

    await expect(page.getByTestId(`cell-${CAP_LINE}-receivedQty`)).toHaveText(`${capLine?.receivedQty} ${capLine?.unit}`);
    await expect(page.getByTestId(`cell-${CAP_LINE}-remainingQty`)).toHaveText(`${capLine?.remainingQty} ${capLine?.unit}`);
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_purchase_order/ });
    mockPage(supa, "purchase-orders/detail-ordered");
    supa.rpc("get_purchase_order", SERVER_ERROR);

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);

    await expect(page.getByTestId("empty-state-title").filter({ visible: true }).first()).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true }).first()).toHaveText(SERVER_ERROR_TEXT);
    await expect(page.getByTestId("page-header-title")).toHaveText("Purchase order");

    supa.rpc("get_purchase_order", "purchase-orders/detail-ordered");
    await page.getByTestId("data-table-retry").click();
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");

    const order = supa.fixture("get_purchase_order", "purchase-orders/detail-ordered");

    await expect(page.getByTestId("page-header-title")).toHaveText(order.number);
    expect(supa.calls("get_purchase_order")).toHaveLength(2);
  });
});

test.describe("Owner purchase order lifecycle", () => {
  test("Send confirms, sends the draft and shows it as ordered", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-draft");
    supa.rpc("send_purchase_order", "purchase-orders/send-owner");

    await page.goto(`/owner/inventory/purchase-orders/${DRAFT_PO}`);
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");

    await page.getByTestId("purchase-order-send").click();
    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("The order is marked as ordered and can no longer be edited.");

    showAfterWrite(supa, "purchase-orders/send-owner");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Purchase order sent");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Ordered");
    await expectActions(page, ["receive", "cancel"]);
    expect(supa.calls("send_purchase_order")).toEqual([{ id: DRAFT_PO }]);
  });

  test("declining the Send confirmation sends nothing", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-draft");

    await page.goto(`/owner/inventory/purchase-orders/${DRAFT_PO}`);
    await page.getByTestId("purchase-order-send").click();
    await page.getByTestId("confirm-dialog-cancel").click();

    await expect(page.getByTestId("confirm-dialog-message")).toBeHidden();
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");
    expect(supa.calls("send_purchase_order")).toEqual([]);
    expect(supa.calls("get_purchase_order")).toHaveLength(1);
  });

  test("a refused Send shows the reason and reloads the order", async ({ page, supa, qaGuard }) => {
    mockPage(supa, "purchase-orders/detail-draft");
    supa.rpc("send_purchase_order", "purchase-orders/send-invalid-status-owner");

    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/send_purchase_order/ });

    await page.goto(`/owner/inventory/purchase-orders/${DRAFT_PO}`);
    await page.getByTestId("purchase-order-send").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Only a draft purchase order can be sent.");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Draft");
    expect(supa.calls("get_purchase_order")).toHaveLength(2);
  });

  test("Cancel confirms, cancels the order and removes every action", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");
    supa.rpc("cancel_purchase_order", "purchase-orders/cancel-owner");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-cancel").click();
    await expect(page.getByTestId("confirm-dialog-message")).toHaveText("Nothing received so far is undone, and no more can be received.");

    showAfterWrite(supa, "purchase-orders/cancel-owner");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Purchase order cancelled");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Cancelled");
    await expectActions(page, []);
    expect(supa.calls("cancel_purchase_order")).toEqual([{ id: ORDERED_PO }]);
  });

  test("Close confirms, closes a partly received order and shows it received", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/receive-partial-owner");
    supa.rpc("close_purchase_order", "purchase-orders/receive-full-owner");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Partly received");
    await page.getByTestId("purchase-order-close").click();

    await expect(page.getByTestId("confirm-dialog-message")).toHaveText(
      "Remaining quantities are treated as short-delivered and the order is marked received."
    );

    showAfterWrite(supa, "purchase-orders/receive-full-owner");
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Purchase order closed");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Received");
    await expectActions(page, []);
    expect(supa.calls("close_purchase_order")).toEqual([{ id: ORDERED_PO }]);
  });

  test("a refused Close shows the reason and keeps the order", async ({ page, supa, qaGuard }) => {
    mockPage(supa, "purchase-orders/receive-partial-owner");
    supa.rpc("close_purchase_order", "purchase-orders/close-invalid-status-owner");
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/close_purchase_order/ });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-close").click();
    await page.getByTestId("confirm-dialog-confirm").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Only a partly received purchase order can be closed.");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Partly received");
  });
});

test.describe("Owner purchase order receiving", () => {
  test("the sheet starts with every outstanding line at its remaining quantity and ordered cost", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-receive").click();

    const order = supa.fixture("get_purchase_order", "purchase-orders/detail-ordered");

    for (const line of order.lines) {
      await expect(page.getByTestId(`purchase-order-receive-line-${line.id}`)).toContainText(
        `${line.itemName} · ${line.remainingQty} ${line.unit} outstanding`
      );

      await expect(page.getByTestId(`purchase-order-receive-line-${line.id}-qty`)).toHaveValue(String(line.remainingQty));
      await expect(page.getByTestId(`purchase-order-receive-line-${line.id}-unit-cost`)).toHaveValue(String(line.unitCost / 100));
    }

    await expect(page.getByTestId("purchase-order-receive-block-reason")).toHaveCount(0);
    await expect(page.getByTestId("purchase-order-receive-submit")).toBeEnabled();
  });

  test("receiving everything sends every line and shows the order received with its receipt", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");
    supa.rpc("receive_purchase_order", "purchase-orders/receive-full-owner");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-receive").click();

    showAfterWrite(supa, "purchase-orders/receive-full-owner");
    await page.getByTestId("purchase-order-receive-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Delivery received");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Received");
    await expect(page.getByTestId("purchase-order-receive-submit")).toBeHidden();
    await expectActions(page, []);

    const order = supa.fixture("get_purchase_order", "purchase-orders/receive-full-owner");
    const [receipt] = order.receipts;

    await expect(page.getByTestId(`purchase-order-receipt-${receipt?.id}`)).toBeVisible();
    await expect(page.getByTestId("purchase-order-summary")).toContainText(formatMoney(order.receivedTotal));

    expect(supa.calls("receive_purchase_order")).toEqual([
      {
        id: ORDERED_PO,
        body: {
          notes: null,
          lines: [
            { lineId: CAP_LINE, qty: 1000, unitCost: 300 },
            { lineId: SEAL_LINE, qty: 1000, unitCost: 150 },
            { lineId: CONTAINER_LINE, qty: 20, unitCost: 18000 },
          ],
        },
      },
    ]);
  });

  test("a partial delivery sends only the lines with a quantity and leaves the order partly received", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");
    supa.rpc("receive_purchase_order", "purchase-orders/receive-partial-owner");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-receive").click();
    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-qty`).fill("400");
    await page.getByTestId(`purchase-order-receive-line-${SEAL_LINE}-qty`).fill("");
    await page.getByTestId(`purchase-order-receive-line-${CONTAINER_LINE}-qty`).fill("0");
    await page.getByTestId("purchase-order-receive-notes").fill("[TEST] first delivery");

    showAfterWrite(supa, "purchase-orders/receive-partial-owner");
    await page.getByTestId("purchase-order-receive-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Delivery received");
    await expect(page.getByTestId("purchase-order-status")).toHaveText("Partly received");
    await expectActions(page, ["receive", "close"]);

    expect(supa.calls("receive_purchase_order")).toEqual([
      { id: ORDERED_PO, body: { notes: "[TEST] first delivery", lines: [{ lineId: CAP_LINE, qty: 400, unitCost: 300 }] } },
    ]);
  });

  test("the sheet blocks an empty, over-quantity or costless delivery with its reason", async ({ page, supa }) => {
    mockPage(supa, "purchase-orders/detail-ordered");

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-receive").click();

    const reason = page.getByTestId("purchase-order-receive-block-reason");
    const submit = page.getByTestId("purchase-order-receive-submit");

    for (const lineId of [CAP_LINE, SEAL_LINE, CONTAINER_LINE]) {
      await page.getByTestId(`purchase-order-receive-line-${lineId}-qty`).fill("");
    }

    await expect(reason).toHaveText("Enter a quantity for at least one line.");
    await expect(submit).toBeDisabled();

    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-qty`).fill("1001");
    await expect(reason).toHaveText("A quantity is more than what is still outstanding.");
    await expect(submit).toBeDisabled();

    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-qty`).fill("1000");
    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-unit-cost`).fill("");
    await expect(reason).toHaveText("Enter a unit cost for every received line.");
    await expect(submit).toBeDisabled();

    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-unit-cost`).fill("3");
    await expect(reason).toHaveCount(0);
    await expect(submit).toBeEnabled();
    expect(supa.calls("receive_purchase_order")).toEqual([]);
  });

  test("an over-receipt and then a status conflict each show their own error and keep the sheet open", async ({ page, supa, qaGuard }) => {
    mockPage(supa, "purchase-orders/detail-ordered");
    supa.rpc("receive_purchase_order", "purchase-orders/receive-over-owner");

    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/receive_purchase_order/ });
    qaGuard.expect({ kind: "http", status: 409, url: /\/rpc\/receive_purchase_order/ });

    await page.goto(`/owner/inventory/purchase-orders/${ORDERED_PO}`);
    await page.getByTestId("purchase-order-receive").click();
    await page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-qty`).fill("500");
    await page.getByTestId("purchase-order-receive-notes").fill("[TEST] second try");
    await page.getByTestId("purchase-order-receive-submit").click();

    await expect(page.getByTestId("purchase-order-receive-error")).toHaveText("Only 1000 left to receive on this line.");
    await expect(page.getByTestId(`purchase-order-receive-line-${CAP_LINE}-qty`)).toHaveValue("500");
    await expect(page.getByTestId("purchase-order-receive-notes")).toHaveValue("[TEST] second try");

    supa.rpc("receive_purchase_order", "purchase-orders/receive-draft-owner");
    await page.getByTestId("purchase-order-receive-submit").click();

    await expect(page.getByTestId("purchase-order-receive-error")).toHaveText("Only an ordered purchase order can be received.");
    expect(supa.calls("receive_purchase_order")).toHaveLength(2);
    await expect(page.getByTestId("purchase-order-receive-submit")).toBeVisible();
  });
});
