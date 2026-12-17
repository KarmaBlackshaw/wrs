import type { TLedgerPage, TStatement } from "@wrs/contract/receivable";

import { formatMoney } from "../../../../utils/money/formatMoney.ts";
import { hasQuery } from "../../support/query.ts";
import type { TRpcArgs } from "../../support/rpc.ts";
import { expect, test } from "../../support/test.ts";
import { SERVER_ERROR, SERVER_ERROR_TEXT } from "../pricing/errors.ts";
import { capturedFixture } from "../../support/capturedFixture.ts";

const VILLARUEL = "00000000-0000-4000-8000-000300000002";
const MISSING_CUSTOMER = "00000000-0000-4000-8000-00000000dead";
const CHARGE = "00000000-0000-4000-8000-001300000272";
const PAYMENT = "00000000-0000-4000-8000-001600000033";
const LEDGER_URL = `/owner/receivables/${VILLARUEL}`;

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function manilaDay(iso: string, daysBack = 0) {
  return new Date(new Date(iso).getTime() + MANILA_OFFSET_MS - daysBack * DAY_MS).toISOString().slice(0, 10);
}

function withBalance(creditBalance: number) {
  return (body: TLedgerPage): TLedgerPage => ({ ...body, summary: { ...body.summary, creditBalance } });
}

function echoRange(body: TStatement, { query }: TRpcArgs<"get_customer_statement">) {
  if (typeof query !== "object" || query == null || Array.isArray(query)) {
    return body;
  }

  const { from, to } = query;

  return typeof from === "string" && typeof to === "string" ? { ...body, from, to } : body;
}

test.describe("Owner customer ledger", () => {
  test("shows the customer, the balance with its aging and the aging buckets", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");

    await page.goto(LEDGER_URL);
    await expect(page.getByTestId("owner-receivable-stats")).toBeVisible();

    const { summary } = supa.fixture("get_customer_ledger", "receivables/ledger");
    const stats = page.getByTestId("owner-receivable-stats");

    await expect(page.getByTestId("page-header-title")).toHaveText(summary.name);
    await expect(page.getByTestId("page-header-subtitle")).toHaveText(summary.phone);
    await expect(stats).toContainText(`Balance owed${formatMoney(summary.creditBalance)}7 days`);
    await expect(stats).toContainText(`Limit ${formatMoney(summary.creditLimit ?? 0)}`);
    await expect(stats).toContainText(`Current${formatMoney(summary.buckets.current)}`);
    await expect(stats).toContainText(`7 days${formatMoney(summary.buckets["7"])}`);
    await expect(stats).toContainText(`15 days${formatMoney(summary.buckets["15"])}`);
    await expect(stats).toContainText(`30+ days${formatMoney(summary.buckets["30+"])}`);
    await expect(page.getByTestId("owner-receivable-record-payment")).toBeEnabled();
    expect(supa.calls("get_customer_ledger")).toEqual([{ id: VILLARUEL, query: { page: 1 } }]);
  });

  test("lists charges and payments with their amounts, open balance and running balance", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");

    await page.goto(LEDGER_URL);
    await expect(page.getByTestId(`data-table-row-${CHARGE}`)).toBeVisible();

    const { items, total } = supa.fixture("get_customer_ledger", "receivables/ledger");
    const charge = items.find(({ id }) => id === CHARGE);
    const payment = items.find(({ id }) => id === PAYMENT);

    await expect(page.getByTestId("panel-count")).toHaveText(`${total} records`);
    await expect(page.getByTestId(`cell-${CHARGE}-kind`)).toHaveText("Charge");
    await expect(page.getByTestId(`cell-${CHARGE}-description`)).toHaveText(charge?.description ?? "");
    await expect(page.getByTestId(`cell-${CHARGE}-charge`)).toHaveText("₱70.00");
    await expect(page.getByTestId(`cell-${CHARGE}-credit`)).toHaveText("—");
    await expect(page.getByTestId(`cell-${CHARGE}-openAmount`)).toHaveText("₱70.00");
    await expect(page.getByTestId(`cell-${CHARGE}-balance`)).toHaveText(formatMoney(charge?.balance ?? 0));

    await expect(page.getByTestId(`cell-${PAYMENT}-kind`)).toHaveText("Payment");
    await expect(page.getByTestId(`cell-${PAYMENT}-description`)).toHaveText(payment?.description ?? "");
    await expect(page.getByTestId(`cell-${PAYMENT}-charge`)).toHaveText("—");
    await expect(page.getByTestId(`cell-${PAYMENT}-credit`)).toHaveText("₱17.00");
    await expect(page.getByTestId(`cell-${PAYMENT}-openAmount`)).toHaveText("—");
    await expect(page.getByTestId(`cell-${PAYMENT}-balance`)).toHaveText(formatMoney(payment?.balance ?? 0));
  });

  test("an adjustment entry shows its own type", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", {
      fixture: "receivables/ledger",
      transform: (body) => ({
        ...body,
        items: body.items.map((item) =>
          item.id === PAYMENT ? { ...item, kind: "adjustment", refType: "adjustment", description: "Adjustment: write-off", credit: 0, charge: 0 } : item
        ),
      }),
    });

    await page.goto(LEDGER_URL);

    await expect(page.getByTestId(`cell-${PAYMENT}-kind`)).toHaveText("Adjustment");
    await expect(page.getByTestId(`cell-${PAYMENT}-description`)).toHaveText("Adjustment: write-off");
  });

  test("a ledger longer than a page shows the range and loads the next page", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");

    supa.rpc("get_customer_ledger", {
      fixture: "receivables/ledger",
      when: hasQuery({ page: 2 }),
      transform: (body) => ({ ...body, items: body.items.slice(0, 7) }),
    });

    await page.goto(LEDGER_URL);
    await expect(page.getByTestId(`data-table-row-${CHARGE}`)).toBeVisible();

    const { total, pageSize } = supa.fixture("get_customer_ledger", "receivables/ledger");

    await expect(page.getByTestId("pagination-summary")).toHaveText(`1–${pageSize} of ${total}`);
    await page.getByTestId("pagination-next").click();

    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByTestId("pagination-summary")).toHaveText(`${pageSize + 1}–${total} of ${total}`);
    expect(supa.calls("get_customer_ledger").at(-1)).toEqual({ id: VILLARUEL, query: { page: 2 } });
  });

  test("an empty ledger shows the empty state", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: (body) => ({ ...body, total: 0, items: [] }) });

    await page.goto(LEDGER_URL);

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("No ledger entries yet");
  });

  test("every entry offers its attachments in the row menu", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");

    await page.goto(LEDGER_URL);
    await page.getByTestId(`data-table-row-${CHARGE}`).getByTestId("row-actions-trigger").click();

    await expect(page.getByTestId(`data-table-row-${CHARGE}`).getByTestId("row-actions-item-attachments")).toBeVisible();
  });

  test("a customer that does not exist shows not found and links back to the list", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/get_customer_ledger/ });
    supa.rpc("get_customer_ledger", "receivables/ledger-not-found");
    supa.rpc("list_receivables", "receivables/list");

    await page.goto(`/owner/receivables/${MISSING_CUSTOMER}`);

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Customer not found");
    await page.getByTestId("owner-receivable-back").click();

    await expect(page).toHaveURL(/\/owner\/receivables$/);
    await expect(page.getByTestId("owner-receivables-stats")).toBeVisible();
  });

  test("a failed load shows the error and Retry recovers", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 500, url: /\/rpc\/get_customer_ledger/ });
    supa.rpc("get_customer_ledger", SERVER_ERROR);

    await page.goto(LEDGER_URL);

    await expect(page.getByTestId("empty-state-title").filter({ visible: true })).toHaveText("Couldn't load");
    await expect(page.getByTestId("empty-state-description").filter({ visible: true })).toHaveText(SERVER_ERROR_TEXT);

    supa.rpc("get_customer_ledger", "receivables/ledger");
    await page.getByTestId("owner-receivable-retry").click();

    await expect(page.getByTestId("owner-receivable-stats")).toBeVisible();
    expect(supa.calls("get_customer_ledger")).toHaveLength(2);
  });

  test("fits a phone screen without sideways scrolling", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");
    await page.setViewportSize({ width: 375, height: 812 });

    await page.goto(LEDGER_URL);
    await expect(page.getByTestId("owner-receivable-stats")).toBeVisible();

    const isOverflowing = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

    expect(isOverflowing).toBe(false);
  });
});

test.describe("Owner customer ledger: record payment", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");
  });

  test("is disabled when the customer owes nothing", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(0) });

    await page.goto(LEDGER_URL);

    await expect(page.getByTestId("owner-receivable-record-payment")).toBeDisabled();
  });

  test("needs an amount no larger than the balance, sends it and shows the new balance", async ({ page, supa }) => {
    supa.rpc("record_receivable_payment", "receivables/record-payment");

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-record-payment").click();

    await expect(page.getByTestId("receivable-payment-amount")).toBeVisible();
    await expect(page.getByTestId("receivable-payment-block-reason")).toHaveText("Enter the amount received");
    await expect(page.getByTestId("receivable-payment-submit")).toBeDisabled();

    await page.getByTestId("receivable-payment-amount").fill("280.01");
    await expect(page.getByTestId("field-error").filter({ visible: true })).toHaveText("Amount is more than the ₱280.00 owed");
    await expect(page.getByTestId("receivable-payment-block-reason")).toHaveText("Fix the highlighted field.");
    await expect(page.getByTestId("receivable-payment-submit")).toBeDisabled();

    await page.getByTestId("receivable-payment-amount").fill("100");
    await expect(page.getByTestId("receivable-payment-block-reason")).toHaveCount(0);

    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(18000) });
    await page.getByTestId("receivable-payment-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Payment recorded");
    await expect(page.getByTestId("owner-receivable-stats")).toContainText("₱180.00");
    expect(supa.calls("record_receivable_payment")).toEqual([{ body: { id: expect.any(String), customerId: VILLARUEL, amount: 10000, method: "cash" } }]);
    expect(supa.calls("get_customer_ledger")).toHaveLength(2);
  });

  test("paying by e-wallet sends that method", async ({ page, supa }) => {
    supa.rpc("record_receivable_payment", "receivables/record-payment-e-wallet");

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-record-payment").click();
    await page.getByTestId("segmented-control-e_wallet").click();
    await page.getByTestId("receivable-payment-amount").fill("50");
    await page.getByTestId("receivable-payment-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Payment recorded");
    expect(supa.calls("record_receivable_payment")).toEqual([{ body: { id: expect.any(String), customerId: VILLARUEL, amount: 5000, method: "e_wallet" } }]);
  });

  test("an amount over the largest allowed money value is refused before sending", async ({ page, supa }) => {
    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(2147483647) });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-record-payment").click();
    await page.getByTestId("receivable-payment-amount").fill("21474836.48");

    await expect(page.getByTestId("field-error").filter({ visible: true })).toHaveText("Amount can't exceed ₱21,474,836.47");
    await expect(page.getByTestId("receivable-payment-submit")).toBeDisabled();
    expect(supa.calls("record_receivable_payment")).toHaveLength(0);
  });

  test("a balance that is already lower on the server shows its message and keeps the amount", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/record_receivable_payment/ });
    supa.rpc("record_receivable_payment", "receivables/record-payment-over-balance");
    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(40000) });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-record-payment").click();
    await page.getByTestId("receivable-payment-amount").fill("280.01");
    await page.getByTestId("receivable-payment-submit").click();

    await expect(page.getByTestId("receivable-payment-error")).toHaveText("Payment is more than the customer owes.");
    await expect(page.getByTestId("receivable-payment-amount")).toHaveValue("280.01");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("reopening the sheet clears the last amount", async ({ page, supa }) => {
    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-record-payment").click();
    await page.getByTestId("receivable-payment-amount").fill("12");
    await page.getByTestId("bottom-sheet-close").filter({ visible: true }).click();
    await page.getByTestId("owner-receivable-record-payment").click();

    await expect(page.getByTestId("receivable-payment-amount")).toHaveValue("");
    expect(supa.calls("record_receivable_payment")).toHaveLength(0);
  });
});

test.describe("Owner customer ledger: adjustment", () => {
  test.beforeEach(({ supa }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");
  });

  test("reducing the balance needs an amount within what is owed and a reason, then sends a negative amount", async ({ page, supa }) => {
    supa.rpc("create_credit_adjustment", "receivables/adjust-decrease");

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-add-adjustment").click();

    await expect(page.getByTestId("receivable-adjustment-block-reason")).toHaveText("Enter the adjustment amount");

    await page.getByTestId("receivable-adjustment-amount").fill("280.01");
    await expect(page.getByTestId("field-error").filter({ visible: true })).toHaveText("Amount is more than the ₱280.00 owed");
    await expect(page.getByTestId("receivable-adjustment-block-reason")).toHaveText("Fix the highlighted field.");

    await page.getByTestId("receivable-adjustment-amount").fill("50");
    await expect(page.getByTestId("receivable-adjustment-block-reason")).toHaveText("A reason is required");

    await page.getByTestId("receivable-adjustment-reason").fill("   ");
    await expect(page.getByTestId("receivable-adjustment-block-reason")).toHaveText("A reason is required");
    await expect(page.getByTestId("receivable-adjustment-submit")).toBeDisabled();

    await page.getByTestId("receivable-adjustment-reason").fill("[TEST] e2e write-off");
    await expect(page.getByTestId("receivable-adjustment-block-reason")).toHaveCount(0);

    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(23000) });
    await page.getByTestId("receivable-adjustment-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Adjustment saved");
    await expect(page.getByTestId("owner-receivable-stats")).toContainText("₱230.00");

    expect(supa.calls("create_credit_adjustment")).toEqual([
      { body: { id: expect.any(String), customerId: VILLARUEL, amount: -5000, reason: "[TEST] e2e write-off" } },
    ]);
  });

  test("increasing the balance may exceed what is owed and sends a positive amount", async ({ page, supa }) => {
    supa.rpc("create_credit_adjustment", "receivables/adjust-increase");

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-add-adjustment").click();
    await page.getByTestId("segmented-control-increase").click();
    await page.getByTestId("receivable-adjustment-amount").fill("500");

    await expect(page.getByTestId("field-error")).toHaveCount(0);

    await page.getByTestId("receivable-adjustment-amount").fill("50");
    await page.getByTestId("receivable-adjustment-reason").fill("[TEST] e2e correction");
    await page.getByTestId("receivable-adjustment-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Adjustment saved");

    expect(supa.calls("create_credit_adjustment")).toEqual([
      { body: { id: expect.any(String), customerId: VILLARUEL, amount: 5000, reason: "[TEST] e2e correction" } },
    ]);
  });

  test("a balance that is already lower on the server shows its message and keeps the form", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/create_credit_adjustment/ });
    supa.rpc("create_credit_adjustment", "receivables/adjust-over-balance");
    supa.rpc("get_customer_ledger", { fixture: "receivables/ledger", transform: withBalance(40000) });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-add-adjustment").click();
    await page.getByTestId("receivable-adjustment-amount").fill("280.01");
    await page.getByTestId("receivable-adjustment-reason").fill("[TEST] e2e write-off");
    await page.getByTestId("receivable-adjustment-submit").click();

    await expect(page.getByTestId("receivable-adjustment-error")).toHaveText("Adjustment is more than the customer owes.");
    await expect(page.getByTestId("receivable-adjustment-reason")).toHaveValue("[TEST] e2e write-off");
    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });
});

test.describe("Owner customer ledger: statement of account", () => {
  test.beforeEach(async ({ page, supa, capturedAt }) => {
    supa.rpc("get_customer_ledger", "receivables/ledger");
    await page.clock.setFixedTime(capturedAt);
  });

  test("defaults to the last 30 days, generates the statement and previews its totals", async ({ page, supa, capturedAt }) => {
    supa.rpc("get_customer_statement", { fixture: "receivables/statement", transform: echoRange });

    const to = manilaDay(capturedAt);
    const from = manilaDay(capturedAt, 29);

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();

    await expect(page.getByTestId("receivable-statement-from")).toHaveValue(from);
    await expect(page.getByTestId("receivable-statement-to")).toHaveValue(to);

    await page.getByTestId("receivable-statement-generate").click();

    const statement = await capturedFixture(supa, "get_customer_statement", "receivables/statement");
    const preview = page.getByTestId("receivable-statement-preview");

    await expect(preview).toContainText(statement.customer.name);
    await expect(preview).toContainText(`Opening balance${formatMoney(statement.openingBalance)}`);
    await expect(preview).toContainText(`Closing balance${formatMoney(statement.closingBalance)}`);
    await expect(preview).toContainText(`Charges${formatMoney(statement.totalCharges)}`);
    await expect(preview).toContainText(`Payments and credits${formatMoney(statement.totalCredits)}`);
    await expect(preview).toContainText(`${statement.entries.length} entries in this period.`);

    for (const row of statement.aging) {
      await expect(preview).toContainText(formatMoney(row.total));
    }

    expect(supa.calls("get_customer_statement")).toEqual([{ id: VILLARUEL, query: { from, to } }]);
  });

  test("Change dates returns to the form and a new range is sent", async ({ page, supa }) => {
    supa.rpc("get_customer_statement", { fixture: "receivables/statement", transform: echoRange });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-generate").click();
    await expect(page.getByTestId("receivable-statement-preview")).toBeVisible();

    await page.getByTestId("receivable-statement-back").click();

    await expect(page.getByTestId("receivable-statement-from")).toBeVisible();

    await page.getByTestId("receivable-statement-from").fill("2026-11-01");
    await page.getByTestId("receivable-statement-to").fill("2026-11-30");
    await page.getByTestId("receivable-statement-generate").click();

    await expect(page.getByTestId("receivable-statement-preview")).toContainText("1 Nov 2026 - 30 Nov 2026");
    expect(supa.calls("get_customer_statement").at(-1)).toEqual({ id: VILLARUEL, query: { from: "2026-11-01", to: "2026-11-30" } });
  });

  test("an end date before the start date blocks generating", async ({ page, supa }) => {
    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-from").fill("2026-12-10");
    await page.getByTestId("receivable-statement-to").fill("2026-12-01");

    await expect(page.getByTestId("receivable-statement-block-reason")).toHaveText("Enter a valid date range.");
    await expect(page.getByTestId("receivable-statement-generate")).toBeDisabled();

    await page.getByTestId("receivable-statement-to").fill("");
    await expect(page.getByTestId("receivable-statement-generate")).toBeDisabled();
    expect(supa.calls("get_customer_statement")).toHaveLength(0);
  });

  test("a range longer than the server allows shows its message and keeps the dates", async ({ page, supa, qaGuard }) => {
    qaGuard.expect({ kind: "http", status: 400, url: /\/rpc\/get_customer_statement/ });
    supa.rpc("get_customer_statement", "receivables/statement-range-too-long");

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-from").fill("2025-01-01");
    await page.getByTestId("receivable-statement-generate").click();

    await expect(page.getByTestId("receivable-statement-error")).toHaveText("Some fields are invalid.");
    await expect(page.getByTestId("receivable-statement-from")).toHaveValue("2025-01-01");
    await expect(page.getByTestId("receivable-statement-preview")).toHaveCount(0);
  });

  test("Download PDF saves the statement under its period name", async ({ page, supa }) => {
    supa.rpc("get_customer_statement", { fixture: "receivables/statement", transform: echoRange });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-from").fill("2026-11-01");
    await page.getByTestId("receivable-statement-to").fill("2026-11-30");
    await page.getByTestId("receivable-statement-generate").click();
    await expect(page.getByTestId("receivable-statement-preview")).toBeVisible();

    const downloading = page.waitForEvent("download");

    await page.getByTestId("receivable-statement-download").click();

    const download = await downloading;

    expect(download.suggestedFilename()).toBe("statement-2026-11-01-to-2026-11-30.pdf");
  });

  test("Share hands the PDF to the device share sheet when it can", async ({ page, supa }) => {
    supa.rpc("get_customer_statement", { fixture: "receivables/statement", transform: echoRange });

    await page.addInitScript(() => {
      const shared: { name: string; title: string }[] = [];

      Object.defineProperty(window, "e2eShared", { value: shared });
      Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });

      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: async ({ files, title }: { files: File[]; title: string }) => {
          shared.push({ name: files[0]?.name ?? "", title });
        },
      });
    });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-from").fill("2026-11-01");
    await page.getByTestId("receivable-statement-to").fill("2026-11-30");
    await page.getByTestId("receivable-statement-generate").click();
    await page.getByTestId("receivable-statement-share").click();

    await expect
      .poll(() => page.evaluate(() => Reflect.get(window, "e2eShared")))
      .toEqual([{ name: "statement-2026-11-01-to-2026-11-30.pdf", title: "Statement of account for Mang Tomas Villaruel" }]);

    await expect(page.getByTestId("toast-message")).toHaveCount(0);
  });

  test("Share falls back to a download when the device cannot share files", async ({ page, supa }) => {
    supa.rpc("get_customer_statement", { fixture: "receivables/statement", transform: echoRange });

    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true });
    });

    await page.goto(LEDGER_URL);
    await page.getByTestId("owner-receivable-statement").click();
    await page.getByTestId("receivable-statement-from").fill("2026-11-01");
    await page.getByTestId("receivable-statement-to").fill("2026-11-30");
    await page.getByTestId("receivable-statement-generate").click();
    await expect(page.getByTestId("receivable-statement-preview")).toBeVisible();

    const downloading = page.waitForEvent("download");

    await page.getByTestId("receivable-statement-share").click();

    expect((await downloading).suggestedFilename()).toBe("statement-2026-11-01-to-2026-11-30.pdf");
    await expect(page.getByTestId("toast-message")).toHaveText("Sharing isn't available here, so the PDF was downloaded");
  });
});
