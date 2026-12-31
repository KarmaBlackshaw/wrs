import { pushFixture, pushedBatches } from "../rider/support.ts";
import { mockReceiptScan, mockReceiptStorage, TINY_PNG, withReceipts } from "../owner/receipts/support.ts";
import { filePathOrSkip, rpcPath } from "../support/backend.ts";
import { expect, test } from "../support/test.ts";
import { QUEUED_TOAST, seedOfflineFunctions } from "./support.ts";

test.describe("Offline files", () => {
  test("an expense with a receipt photo waits offline and uploads the file before its ops", async ({ page, context, supa, capturedAt, qaShot }) => {
    const order: string[] = [];

    await page.clock.setFixedTime(capturedAt);
    supa.rpc("list_expenses", "expenses/list");
    supa.rpc("list_expense_categories", "expenses/categories");
    supa.rpc("list_consumables", "consumables/list");
    supa.rpc("push_ops", pushFixture("sync/push-rpc-supplier-applied"));
    await seedOfflineFunctions(page, supa);
    const storage = await mockReceiptStorage(page);

    const filesPath = filePathOrSkip();

    await page.route(
      (url) => url.pathname.startsWith(filesPath),
      (route) => {
        if (route.request().method() === "POST") {
          order.push("upload");
        }

        return route.fallback();
      }
    );

    await page.route(`**${rpcPath("push_ops")}`, (route) => {
      order.push("push_ops");

      return route.fallback();
    });

    await page.goto("/owner/money/expenses");
    await expect(page.getByTestId("expenses-total")).toBeVisible();
    await page.getByTestId("owner-expenses-add").click();
    await expect(page.getByTestId("expense-save")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("expense-save")).toBeHidden();

    await context.setOffline(true);
    await expect(page.getByTestId("sync-status")).toHaveText("Offline");

    await page.getByTestId("owner-expenses-add").click();
    await page.getByTestId("expense-amount").fill("12.34");
    await page.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });
    await page.getByTestId("expense-save").click();

    await expect(page.getByTestId("toast-message")).toHaveText(QUEUED_TOAST);
    await expect(page.getByTestId("expense-save")).toBeHidden();
    await expect(page.getByTestId("sync-status")).toHaveText("Offline · 2 pending");
    expect(storage.uploads).toEqual([]);

    await page.getByTestId("sync-status").click();

    await expect(page.getByTestId("sync-op-label")).toHaveText(["Create file", "Create expense"]);
    await expect(page.getByTestId("sync-op-detail")).toHaveText(["Waiting", "Waiting"]);
    await qaShot("owner-expense-photo-pending");

    await page.keyboard.press("Escape");
    await context.setOffline(false);

    await expect(page.getByTestId("sync-status")).toHaveText("Synced");

    expect(order).toEqual(["upload", "push_ops"]);
    expect(storage.uploads).toHaveLength(1);

    const [batch] = pushedBatches(supa);

    expect(pushedBatches(supa)).toHaveLength(1);
    expect(batch?.map((op) => op.kind)).toEqual(["rpc.call", "rpc.call"]);

    expect(batch).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ fn: "create_file", args: { body: { id: storage.uploads[0], originalName: "receipt.png" } } }),
      }),
      expect.objectContaining({
        payload: expect.objectContaining({
          fn: "create_expense",
          args: { body: expect.objectContaining({ amount: 1234, receiptFileId: storage.uploads[0] }) },
        }),
      }),
    ]);

    expect(supa.calls("create_expense")).toHaveLength(0);
    expect(supa.calls("create_file")).toHaveLength(0);
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("a receipt photo taken offline is not scanned", async ({ page, context, supa, capturedAt }) => {
      await page.clock.setFixedTime(capturedAt);
      supa.rpc("list_receipt_options", "receipts/options");
      supa.rpc("list_receipts", { fixture: "receipts/list", transform: (body) => withReceipts(body) });
      await seedOfflineFunctions(page, supa);
      await mockReceiptStorage(page);
      const scans = await mockReceiptScan(page);

      await page.goto("/owner/receipts");
      await expect(page.getByTestId("panel-count")).toHaveText("3 records");
      await page.getByTestId("owner-receipts-scan").click();
      await expect(page.getByTestId("receipt-sheet")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("receipt-sheet")).toBeHidden();

      await context.setOffline(true);
      await expect(page.getByTestId("sync-status")).toHaveText("Offline");

      await page.getByTestId("owner-receipts-scan").click();

      const sheet = page.getByTestId("receipt-sheet");

      await sheet.getByTestId("file-input-control").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: TINY_PNG });
      await sheet.getByTestId("receipt-sheet-merchant").fill("[TEST] Typed offline");
      await sheet.getByTestId("receipt-sheet-total").fill("120");
      await sheet.getByTestId("receipt-sheet-assign").getByTestId("segmented-control-personal").click();

      await expect(sheet.getByTestId("receipt-sheet-save")).toBeEnabled();
      await expect(sheet.getByTestId("receipt-sheet-scan-status")).toHaveCount(0);
      await expect(sheet.getByTestId("receipt-sheet-merchant")).toHaveValue("[TEST] Typed offline");
      expect(scans).toEqual([]);
    });
  });
});
