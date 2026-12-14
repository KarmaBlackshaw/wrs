import type { TWriteCapture } from "../../support/writes.ts";

const RAMIL = "00000000-0000-4000-8000-000100000004";
const RIDER_ROLE = "00000000-0000-4000-a000-000000000003";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "roles/create-supervisor",
    user: "owner",
    fn: "create_role",
    args: { body: { name: "Shift Supervisor", permissions: ["sales.view", "sales.manage"] } },
  },
  {
    fixture: "roles/create-duplicate",
    user: "owner",
    fn: "create_role",
    args: { body: { name: "Owner", permissions: ["sales.view"] } },
  },
  {
    fixture: "employees/set-access",
    user: "owner",
    fn: "set_employee_access",
    args: { id: RAMIL, body: { roleId: RIDER_ROLE, permissions: ["trips.drive", "inventory.logs"] } },
  },
];
