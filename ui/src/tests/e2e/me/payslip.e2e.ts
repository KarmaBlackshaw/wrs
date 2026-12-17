import { expect, test } from "../support/test.ts";

const PESO = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

const DRAFT_RUN_ID = "807226d5-305a-42ca-afcf-817e832dcbca";

function peso(centavos: number) {
  return PESO.format(centavos / 100);
}

test.describe("Payslip", () => {
  test.use({ user: "washer" });

  test("opens a finalized payslip from the Me list and shows every amount", async ({ page, supa }) => {
    supa.rpc("get_me_summary", "me/summary-washer");
    supa.rpc("get_my_payslip", "me/payslip-washer");

    await page.goto("/me");
    await expect(page.getByTestId("me-pto")).toBeVisible();
    const [{ runId }] = supa.fixture("get_me_summary", "me/summary-washer").payslips;
    await page.getByTestId(`row-open-${runId}`).click();

    await expect(page).toHaveURL(new RegExp(`/me/payslips/${runId}$`));
    await expect(page.getByTestId("payslip-net")).toBeVisible();
    const payslip = supa.fixture("get_my_payslip", "me/payslip-washer");

    await expect(page.getByTestId("page-header-title")).toHaveText("Payslip");
    await expect(page.getByTestId("payslip-base")).toHaveText(peso(payslip.base));
    await expect(page.getByTestId("payslip-incentive")).toHaveText(peso(payslip.incentive));
    await expect(page.getByTestId("payslip-adjustments-total")).toHaveText(peso(payslip.adjustmentsTotal));
    await expect(page.getByTestId("payslip-gross")).toHaveText(peso(payslip.gross));
    await expect(page.getByTestId("payslip-credit-held")).toHaveText(peso(payslip.creditHeld));
    await expect(page.getByTestId("payslip-carried-over")).toHaveText(peso(payslip.carriedOver));
    await expect(page.getByTestId("payslip-paid-leave")).toHaveText(String(payslip.paidLeaveDays));
    await expect(page.getByTestId("payslip-unpaid-leave")).toHaveText(String(payslip.unpaidLeaveDays));
    await expect(page.getByTestId("payslip-net")).toHaveText(peso(payslip.net));
    expect(supa.calls("get_my_payslip")).toEqual([{ run_id: runId }]);
  });

  test("lists adjustments, deductions and credit paid back", async ({ page, supa }) => {
    const advance = supa.fixture("request_loan", "loan/request-advance-washer");
    const adjustment = { id: "00000000-0000-4000-8000-00000000a001", reason: "Holiday bonus", amount: 2500 };

    supa.rpc("get_my_payslip", {
      fixture: "me/payslip-washer",
      transform: (body) => ({
        ...body,
        adjustments: [adjustment],
        adjustmentsTotal: 2500,
        gross: 42500,
        deductions: [{ kind: "advance", amount: 5000, refId: advance.id, note: "Taken on 20 Nov" }],
        deductionsTotal: 5000,
        creditPayback: 1000,
        net: 38500,
      }),
    });

    await page.goto("/me/payslips/b5e30c05-4c51-4fb1-b5a3-991ea2eb2929");

    await expect(page.getByTestId("payslip-adjustments-total")).toHaveText(peso(2500));
    await expect(page.getByTestId(`payslip-adjustment-${adjustment.id}`)).toHaveText("Holiday bonus");
    await expect(page.getByTestId("payslip-gross")).toHaveText(peso(42500));
    await expect(page.getByTestId(`cell-advance-${advance.id}-kind`)).toContainText("Advance");
    await expect(page.getByTestId(`cell-advance-${advance.id}-kind`)).toContainText("Taken on 20 Nov");
    await expect(page.getByTestId(`cell-advance-${advance.id}-amount`)).toHaveText(peso(5000));
    await expect(page.getByTestId("payslip-deductions-total")).toHaveText(peso(5000));
    await expect(page.getByTestId("payslip-credit-payback")).toHaveText(peso(1000));
    await expect(page.getByTestId("payslip-net")).toHaveText(peso(38500));
  });

  test("a payslip without deductions or credit paid back hides those blocks", async ({ page, supa }) => {
    supa.rpc("get_my_payslip", "me/payslip-washer");

    await page.goto("/me/payslips/b5e30c05-4c51-4fb1-b5a3-991ea2eb2929");

    await expect(page.getByTestId("payslip-deductions").getByTestId("empty-state-title")).toHaveText("No deductions");
    await expect(page.getByTestId("payslip-deductions-total")).toBeHidden();
    await expect(page.getByTestId("payslip-credit-payback")).toBeHidden();
    await expect(page.getByTestId("payslip-net")).toBeVisible();
  });

  test("a draft payslip says it is not available yet", async ({ page, supa, qaGuard }) => {
    supa.rpc("get_my_payslip", "me/payslip-draft-washer");
    qaGuard.expect({ kind: "http", status: 404, url: /\/rpc\/get_my_payslip/ });

    await page.goto(`/me/payslips/${DRAFT_RUN_ID}`);

    await expect(page.getByTestId("empty-state-title")).toHaveText("Payslip not available");
    await expect(page.getByTestId("empty-state-description")).toHaveText("This payslip isn't available yet.");
    await expect(page.getByTestId("payslip-net")).toBeHidden();
    expect(supa.calls("get_my_payslip")).toEqual([{ run_id: DRAFT_RUN_ID }]);
  });
});
