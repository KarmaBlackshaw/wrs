import type { TWriteCapture } from "../../support/writes.ts";

const CONSUMABLES_CATEGORY = "00000000-0000-4000-8000-000800000001";

const DRAFT_PAY_RUN = "807226d5-305a-42ca-afcf-817e832dcbca";

const RAMIL = "00000000-0000-4000-8000-000100000004";

const REQUESTED_LOAN = "f3db37e0-b2e5-4d70-92d0-fede4a7de301";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "expenses/create-owner",
    user: "owner",
    fn: "create_expense",
    args: { body: { categoryId: CONSUMABLES_CATEGORY, amount: 12550, note: "[TEST] e2e expense" } },
  },
  {
    fixture: "expenses/create-note-too-long-owner",
    user: "owner",
    fn: "create_expense",
    args: { body: { categoryId: CONSUMABLES_CATEGORY, amount: 1000, note: "x".repeat(256) } },
  },
  { fixture: "payroll/update-days", user: "owner", fn: "update_pay_line_days", args: { id: DRAFT_PAY_RUN, employee_id: RAMIL, body: { daysWorked: 14 } } },
  { fixture: "loans/reject", user: "owner", fn: "reject_loan", args: { id: REQUESTED_LOAN, body: { reason: "Not this month" } } },
  {
    fixture: "settings/create-daily-quota",
    user: "owner",
    fn: "create_setting",
    args: { body: { key: "rider.dailyQuota", value: 120, effectiveFrom: "2026-12-11" } },
  },
];
