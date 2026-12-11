import type { Page } from "@playwright/test";

import { expect, test, type TSupabaseMock } from "../support/test.ts";

const PESO = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

function peso(centavos: number) {
  return PESO.format(centavos / 100);
}

function mockSummary(supa: TSupabaseMock) {
  supa.rpc("get_me_summary", "me/summary-washer");
}

async function pressDigits({ page, pad, digits }: { page: Page; pad: string; digits: string }) {
  for (const digit of digits) {
    await page.getByTestId(pad).getByTestId(`number-pad-key-${digit}`).click();
  }
}

test.describe("Me", () => {
  test.use({ user: "washer" });

  test("shows the paid time off, payslips and loans of the signed-in employee", async ({ page, supa }) => {
    mockSummary(supa);

    await page.goto("/me");

    await expect(page.getByTestId("page-header-title")).toHaveText("Me");
    await expect(page.getByTestId("page-header-subtitle")).toHaveText("Boyet Reyes");
    await expect(page.getByTestId("me-pto")).toBeVisible();
    const { pto, payslips, loans } = supa.fixture("get_me_summary", "me/summary-washer");

    await expect(page.getByTestId("me-pto")).toContainText(`${pto.remaining} days left`);
    await expect(page.getByTestId("me-pto")).toContainText(`${pto.used} of ${pto.allowance} days used in ${pto.year}`);

    await expect(page.getByTestId("payslips-table").getByTestId("panel-count")).toHaveText(
      `${payslips.length} ${payslips.length === 1 ? "record" : "records"}`
    );

    for (const payslip of payslips) {
      await expect(page.getByTestId(`cell-${payslip.runId}-net`)).toHaveText(peso(payslip.net));
    }

    for (const loan of loans) {
      await expect(page.getByTestId(`cell-${loan.id}-principal`)).toHaveText(peso(loan.principal));
    }

    expect(supa.calls("get_me_summary")).toHaveLength(1);
  });

  test("a released loan shows its balance, next installment and status", async ({ page, supa }) => {
    const requested = supa.fixture("request_loan", "loan/request-loan-washer");
    const nextInstallment = { loanId: requested.id, seq: 1, due: "2026-12-25", principalPart: 25000, interestPart: 2000, paid: false, payRunId: null };
    const released = { ...requested, status: "released", releasedAt: "2026-12-01T02:00:00.000Z", nextInstallment };

    supa.rpc("get_me_summary", { fixture: "me/summary-washer", transform: (body) => ({ ...body, loans: [released] }) });

    await page.goto("/me");

    await expect(page.getByTestId(`cell-${released.id}-type`)).toContainText("Loan");
    await expect(page.getByTestId(`cell-${released.id}-type`)).toContainText("4 month(s)");
    await expect(page.getByTestId(`cell-${released.id}-principal`)).toHaveText(peso(100000));
    await expect(page.getByTestId(`cell-${released.id}-balance`)).toHaveText(peso(100000));
    await expect(page.getByTestId(`cell-${released.id}-nextInstallment`)).toContainText("25 Dec 2026");
    await expect(page.getByTestId(`cell-${released.id}-nextInstallment`)).toContainText(peso(27000));
    await expect(page.getByTestId(`cell-${released.id}-status`)).toHaveText("Released");
  });

  test("shows both empty states when there is nothing yet", async ({ page, supa }) => {
    supa.rpc("get_me_summary", { fixture: "me/summary-washer", transform: (body) => ({ ...body, payslips: [], loans: [] }) });

    await page.goto("/me");

    await expect(page.getByTestId("payslips-table").getByTestId("empty-state-title")).toHaveText("No payslips yet");
    await expect(page.getByTestId("payslips-table").getByTestId("empty-state-description")).toHaveText("Payslips appear here once a payroll run is finalized.");
    await expect(page.getByTestId("loans-table").getByTestId("empty-state-title")).toHaveText("No loans or advances");
    await expect(page.getByTestId("loans-table").getByTestId("empty-state-description")).toHaveText("Request an advance or loan to see it here.");
  });

  test("requests an advance and lists it after saving", async ({ page, supa }) => {
    const created = supa.fixture("request_loan", "loan/request-advance-washer");

    supa.rpc("request_loan", "loan/request-advance-washer");

    supa.rpc("get_me_summary", {
      fixture: "me/summary-washer",
      transform: (body) => (supa.calls("request_loan").length > 0 ? { ...body, loans: [created, ...body.loans] } : body),
    });

    await page.goto("/me");
    await expect(page.getByTestId("me-pto")).toBeVisible();
    await page.getByTestId("me-request-loan").click();
    await expect(page.getByTestId("loan-sheet")).toBeVisible();
    await expect(page.getByTestId("loan-submit")).toBeDisabled();
    await expect(page.getByTestId("loan-term")).toBeHidden();
    await pressDigits({ page, pad: "loan-amount-pad", digits: "50000" });
    await page.getByTestId("loan-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Request sent for approval");
    await expect(page.getByTestId("loan-sheet")).toBeHidden();
    await expect(page.getByTestId(`cell-${created.id}-type`)).toHaveText("Advance");
    await expect(page.getByTestId(`cell-${created.id}-principal`)).toHaveText(peso(50000));
    await expect(page.getByTestId(`cell-${created.id}-balance`)).toHaveText("—");
    await expect(page.getByTestId(`cell-${created.id}-nextInstallment`)).toHaveText("—");
    await expect(page.getByTestId(`cell-${created.id}-status`)).toHaveText("Requested");
    expect(supa.calls("request_loan")).toEqual([{ body: { type: "advance", principal: 50000 } }]);
    expect(supa.calls("get_me_summary")).toHaveLength(2);
  });

  test("requests a loan with a term", async ({ page, supa }) => {
    const created = supa.fixture("request_loan", "loan/request-loan-washer");

    mockSummary(supa);
    supa.rpc("request_loan", "loan/request-loan-washer");

    supa.rpc("get_me_summary", {
      fixture: "me/summary-washer",
      transform: (body) => (supa.calls("request_loan").length > 0 ? { ...body, loans: [created, ...body.loans] } : body),
    });

    await page.goto("/me");
    await expect(page.getByTestId("me-pto")).toBeVisible();
    await page.getByTestId("me-request-loan").click();
    await page.getByTestId("segmented-control-loan").click();
    await expect(page.getByTestId("loan-term").getByTestId("stepper-value")).toHaveText("3");
    await page.getByTestId("loan-term").getByTestId("stepper-increment").click();
    await expect(page.getByTestId("loan-term").getByTestId("stepper-value")).toHaveText("4");
    await pressDigits({ page, pad: "loan-amount-pad", digits: "100000" });
    await page.getByTestId("loan-submit").click();

    await expect(page.getByTestId("toast-message")).toHaveText("Request sent for approval");
    await expect(page.getByTestId(`cell-${created.id}-type`)).toContainText("Loan");
    await expect(page.getByTestId(`cell-${created.id}-type`)).toContainText("4 month(s)");
    await expect(page.getByTestId(`cell-${created.id}-principal`)).toHaveText(peso(100000));
    expect(supa.calls("request_loan")).toEqual([{ body: { type: "loan", principal: 100000, termMonths: 4 } }]);
  });

  test("an amount over the maximum keeps the sheet open with the error", async ({ page, supa, qaGuard }) => {
    mockSummary(supa);
    supa.rpc("request_loan", "loan/over-max-washer");
    qaGuard.expect({ kind: "http", status: 422, url: /\/rpc\/request_loan/ });

    await page.goto("/me");
    await expect(page.getByTestId("me-pto")).toBeVisible();
    await page.getByTestId("me-request-loan").click();
    await pressDigits({ page, pad: "loan-amount-pad", digits: "99999999" });
    await page.getByTestId("loan-submit").click();

    await expect(page.getByTestId("loan-error")).toHaveText("The amount is over the maximum you can borrow.");
    await expect(page.getByTestId("loan-sheet")).toBeVisible();
    await expect(page.getByTestId("toast-message")).toBeHidden();
    expect(supa.calls("request_loan")).toEqual([{ body: { type: "advance", principal: 99999999 } }]);
    expect(supa.calls("get_me_summary")).toHaveLength(1);
  });
});
