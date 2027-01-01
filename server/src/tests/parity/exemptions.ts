import type { TExemption } from "./types.ts";

export const exemptions: readonly TExemption[] = [
  {
    fn: "update_employee",
    code: "reference.not_found",
    proof: "supabase/migrations/20261211150350_permission_employees.sql:218",
    reason: "update_employee calls app.employee_input(body, true), which leaves role_id null at line 218 so the role lookup at line 222 cannot run",
    closureHash: "2e92e1c21619d25a82490d7fcd9590f9fc2f10d73da4ef977ffee8e2f9a5106b",
  },
];
