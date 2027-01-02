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
    fn: "open_drawer",
    code: "not_found",
    proof: "supabase/migrations/20261210085753_drawer.sql:276",
    reason: "open_drawer loads only the session it just inserted",
    closureHash: "3ccb8e1fbb76ba29930ecec15888db3a7a16a500a58eb68f1a977bd920e997a6",
  },
  {
    fn: "close_drawer",
    code: "not_found",
    proof: "supabase/migrations/20261210085753_drawer.sql:182",
    reason: "close_drawer loads only the session it just locked and updated",
    closureHash: "96465a4fc16c5aee00d1a9a4ed86b0777159bf3d60410a5a7fd7796d136c8a92",
  },
  {
    fn: "create_expense",
    code: "not_found",
    proof: "supabase/migrations/20261210085753_drawer.sql:182",
    reason: "create_expense reads the session only through app.require_open, which loads the id it just locked",
    closureHash: "467beb28af2ed1720b13e49f50885dcca6e08e6406c556b73e0c72993e17c729",
  },
  {
    fn: "get_current_drawer",
    code: "not_found",
    proof: "supabase/migrations/20261210085753_drawer.sql:230",
    reason: "get_current_drawer reads the breakdown only of the session it just selected",
    closureHash: "06f3a6cdab4832074e0af340743a41c2147dd8ad96224634adc4d51a2ca440d1",
  },
  {
    fn: "list_drawer_sessions",
    code: "not_found",
    proof: "supabase/migrations/20261210085753_drawer.sql:367",
    reason: "list_drawer_sessions summarises only rows it just selected",
    closureHash: "152c92fd6c72460cd4b6b3dc7659493fe0b8e2f4f245868fe6710b7eae82b406",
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
  {
    fn: "release_loan",
    code: "drawer.not_open",
    proof: "supabase/migrations/20261211150310_permission_branches_money.sql:126",
    reason:
      "release_loan passes is_drawer false to app.record_expense at line 126, and app.require_open runs there only inside 'if is_drawer' (line 17 of the same file)",
    closureHash: "1903c19e2829871428cb74046ebb132b4fc4b34cf1d6f1df143227ed6e830bf5",
  },
  {
    fn: "create_pay_run",
    code: "reference.not_found",
    proof: "supabase/migrations/20261211150310_permission_branches_money.sql:294",
    reason:
      "line 294 computes only employees from app.eligible_pay_employee_ids, which takes those with a pay plan that covers the last day, the filter app.plan_in_effect uses again; only a plan change that commits during the call could differ",
    closureHash: "cb8d1121f623a1a64c284f882bdce04aadb96234be33a61f070161e9a214f0f2",
  },
  {
    fn: "create_pay_run",
    code: "not_found",
    proof: "supabase/migrations/20261211150310_permission_branches_money.sql:298",
    reason:
      "line 298 reads only the run the call just inserted, and app.pto_balance gets only employee ids that app.eligible_pay_employee_ids joined to public.employees",
    closureHash: "cb8d1121f623a1a64c284f882bdce04aadb96234be33a61f070161e9a214f0f2",
  },
];
