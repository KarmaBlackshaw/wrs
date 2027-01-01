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
];
