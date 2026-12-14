import { pressDigits } from "../../cashier/numberPad.ts";
import { TINY_PNG, mockReceiptStorage } from "../../owner/receipts/support.ts";
import { runRowAction } from "../../support/rowActions.ts";
import { expect, type TSupabaseMock } from "../../support/test.ts";
import type { TQueuedCase, TQueuedCtx } from "../support.ts";

const RAMIL = "00000000-0000-4000-8000-000100000004";
const RUN = "807226d5-305a-42ca-afcf-817e832dcbca";
const REQUESTED_LOAN = "f3db37e0-b2e5-4d70-92d0-fede4a7de301";
const OTHER_REQUESTED_LOAN = "c4eb1085-ee3f-43ae-98a7-e7a38ca8c9e1";
const SHORTAGE = "00000000-0000-4000-8000-00aa00000001";

const WASHER_ROLE = "00000000-0000-4000-a000-000000000004";

function mockEmployees(supa: TSupabaseMock) {
  supa.rpc("list_employees", "employees/list");
  supa.rpc("list_role_options", "roles/options");
}

async function openEmployees({ page }: TQueuedCtx) {
  await page.goto("/owner/people");
  await expect(page.getByTestId(`data-table-row-${RAMIL}`)).toBeVisible();
}

function mockLoans(supa: TSupabaseMock) {
  supa.rpc("list_loans", "loans/list");
}

async function openLoans({ page }: TQueuedCtx) {
  await page.goto("/owner/people/loans");
  await expect(page.getByTestId(`data-table-row-${REQUESTED_LOAN}`)).toBeVisible();
}

function mockRun(supa: TSupabaseMock) {
  supa.rpc("list_pay_runs", "payroll/runs");
  supa.rpc("get_pay_run", "payroll/run");
}

async function openRun({ page }: TQueuedCtx) {
  await page.goto(`/owner/people/payroll/${RUN}`);
  await expect(page.getByTestId(`data-table-row-${RAMIL}`)).toBeVisible();
}

export const PEOPLE_CASES: TQueuedCase[] = [
  {
    name: "employee add closes and says saved offline",
    fns: ["create_employee"],
    mock: mockEmployees,
    open: openEmployees,
    act: async ({ page }) => {
      await page.getByTestId("owner-people-add").click();
      await page.getByTestId("employee-add-first-name").fill("[TEST] Offline");
      await page.getByTestId("employee-add-last-name").fill("Employee");
      await page.getByTestId("employee-add-username").fill("test.offline");
      await page.getByTestId("employee-add-password").fill("offline-pass-1");
      await page.getByTestId("employee-add-role").click();
      await page.getByTestId(`select-option-${WASHER_ROLE}`).filter({ visible: true }).click();
      await page.getByTestId("employee-add-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("employee-add-submit")).toBeHidden();
    },
  },
  {
    name: "employee edit closes and says saved offline",
    fns: ["update_employee"],
    mock: mockEmployees,
    open: openEmployees,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${RAMIL}`), "edit");
      await page.getByTestId("employee-edit-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("employee-edit-submit")).toBeHidden();
    },
  },
  {
    name: "employee password closes and says saved offline",
    fns: ["set_employee_password"],
    mock: mockEmployees,
    open: openEmployees,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${RAMIL}`), "reset-password");
      await page.getByTestId("employee-password-input").fill("offline-pass-2");
      await page.getByTestId("employee-password-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("employee-password-submit")).toBeHidden();
    },
  },
  {
    name: "pay plan closes and says saved offline",
    fns: ["create_pay_plan"],
    mock: (supa) => {
      supa.rpc("get_employee", "employees/detail");
      supa.rpc("get_employee_access", "employees/access");
      supa.rpc("list_attachments", "attachments/employee-detail");
    },
    open: async ({ page }) => {
      await page.goto(`/owner/people/employees/${RAMIL}`);
      await expect(page.getByTestId("employee-current-plan")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("employee-edit-pay-plan").click();
      await page.getByTestId("employee-pay-plan-base-rate").fill("800");
      await page.getByTestId("employee-pay-plan-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("employee-pay-plan-submit")).toBeHidden();
    },
  },
  {
    name: "loan release closes and says saved offline",
    fns: ["create_file", "release_loan"],
    mock: mockLoans,
    open: async (ctx) => {
      await mockReceiptStorage(ctx.page);
      await openLoans(ctx);
    },
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${REQUESTED_LOAN}`), "release");
      await page.getByTestId("file-input-control").setInputFiles({ name: "iou.png", mimeType: "image/png", buffer: TINY_PNG });
      await page.getByTestId("loan-release-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("loan-release-submit")).toBeHidden();
    },
  },
  {
    name: "loan reject clears the target and says saved offline",
    fns: ["reject_loan"],
    mock: mockLoans,
    open: openLoans,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${OTHER_REQUESTED_LOAN}`), "reject");
      await page.getByTestId("reason-sheet-reason").fill("Not this month");
      await page.getByTestId("reason-sheet-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("reason-sheet-submit")).toBeHidden();
      await expect(page.getByTestId(`data-table-row-${OTHER_REQUESTED_LOAN}`)).toBeVisible();
    },
  },
  {
    name: "new pay run closes and says saved offline",
    fns: ["create_pay_run"],
    mock: (supa) => supa.rpc("list_pay_runs", "payroll/runs"),
    open: async ({ page }) => {
      await page.goto("/owner/people/payroll");
      await expect(page.getByTestId("payroll-new-run")).toBeVisible();
      await expect(page.getByTestId("panel-count")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("payroll-new-run").click();
      await page.getByTestId("payroll-new-run-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("payroll-new-run-submit")).toBeHidden();
      await expect(page).toHaveURL(/\/owner\/people\/payroll$/);
    },
  },
  {
    name: "pay days closes and says saved offline",
    fns: ["update_pay_line_days"],
    mock: mockRun,
    open: openRun,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${RAMIL}`), "edit-days");
      await page.getByTestId("payroll-days-input").fill("14");
      await page.getByTestId("payroll-days-save").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("payroll-days-save")).toBeHidden();
    },
  },
  {
    name: "pay adjustment closes and says saved offline",
    fns: ["add_pay_adjustment"],
    mock: mockRun,
    open: openRun,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${RAMIL}`), "adjust");
      await page.getByTestId("payroll-adjust-amount").fill("50");
      await page.getByTestId("payroll-adjust-reason").fill("[TEST] bonus");
      await page.getByTestId("payroll-adjust-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("payroll-adjust-submit")).toBeHidden();
    },
  },
  {
    name: "shortage exclude clears the target and says saved offline",
    fns: ["exclude_pay_run_shortage"],
    mock: (supa) => {
      supa.rpc("list_pay_runs", "payroll/runs");

      supa.rpc("get_pay_run", {
        fixture: "payroll/run",
        transform: (body) => ({
          ...body,
          lines: body.lines.map((line) =>
            line.employeeId === RAMIL ? { ...line, deductions: [...line.deductions, { kind: "shortage", note: "Short", refId: SHORTAGE, amount: 5000 }] } : line
          ),
        }),
      });
    },
    open: openRun,
    act: async ({ page }) => {
      await runRowAction(page.getByTestId(`data-table-row-${RAMIL}`), "exclude-shortage-short-₱-50-00");
      await page.getByTestId("reason-sheet-reason").fill("Counted wrong");
      await page.getByTestId("reason-sheet-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("reason-sheet-submit")).toBeHidden();
    },
  },
];

export const LOAN_REQUEST_CASES: TQueuedCase[] = [
  {
    name: "loan request closes and says saved offline",
    fns: ["request_loan"],
    mock: (supa) => supa.rpc("get_me_summary", "me/summary-washer"),
    open: async ({ page }) => {
      await page.goto("/me");
      await expect(page.getByTestId("me-pto")).toBeVisible();
    },
    act: async ({ page }) => {
      await page.getByTestId("me-request-loan").click();
      await pressDigits(page.getByTestId("loan-amount-pad"), "50000");
      await page.getByTestId("loan-submit").click();
    },
    after: async ({ page }) => {
      await expect(page.getByTestId("loan-sheet")).toBeHidden();
    },
  },
];
