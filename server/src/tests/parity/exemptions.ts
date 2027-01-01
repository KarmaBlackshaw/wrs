import type { TExemption } from "./types.ts";

export const exemptions: readonly TExemption[] = [
  {
    fn: "update_employee",
    code: "reference.not_found",
    proof: "supabase/migrations/20261211150350_permission_employees.sql:218",
    reason: "update_employee calls app.employee_input(body, true), which leaves role_id null at line 218 so the role lookup at line 222 cannot run",
    closureHash: "2e92e1c21619d25a82490d7fcd9590f9fc2f10d73da4ef977ffee8e2f9a5106b",
  },
  {
    fn: "update_receipt",
    code: "file.type_not_allowed",
    proof: "supabase/migrations/20261211110200_receipts.sql:230",
    reason: "update_receipt calls app.receipt_input(body, true), and the photo check is inside 'if not is_update' at line 230",
    closureHash: "daff743088032fe5d5f835a454388262b8b8473df6f0de9ef75f218d85e8e72e",
  },
  {
    fn: "create_customer",
    code: "customer.interval_required",
    proof: "supabase/migrations/20261211150300_permission_branches_field.sql:123",
    reason: "the check at line 123 runs only in record mode, and no direct call has that mode",
    closureHash: "56d33a168f1a28c41a878c6d3ece73f58f90586a8d02ab6d9396e60777aa76d0",
  },
  {
    fn: "create_customer",
    code: "not_found",
    proof: "supabase/migrations/20261210085756_customers_read.sql:224",
    reason: "create_customer calls get_customer only with the id it just inserted, or with the id it just found by phone",
    closureHash: "56d33a168f1a28c41a878c6d3ece73f58f90586a8d02ab6d9396e60777aa76d0",
  },
  {
    fn: "create_waiver_request",
    code: "not_found",
    proof: "supabase/migrations/20261210085803_waiver.sql:55",
    reason: "app.request_waiver calls app.get_waiver_request only with an id it just found or just inserted, and the only request kind is waiver",
    closureHash: "d19442701f42232a87e16a10b36be401b80ff3137b2dfbeee78f35c9833e74af",
  },
  {
    fn: "request_loan",
    code: "not_found",
    proof: "supabase/migrations/20261210151124_loans.sql:273",
    reason:
      "request_loan calls app.get_loan only with an id it just inserted: line 273 after the insert at line 270, and line 250 after the insert at line 247",
    closureHash: "776e53dbcbc57e5b269e7cc12cd629889acd4c4caf5ca4aa4db488f781b922e9",
  },
];
