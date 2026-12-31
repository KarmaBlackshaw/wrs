import { MULTI_ID } from "./employeeIds.ts";
import { FIRST_ADMIN_SETUP } from "./firstAdminSetup.ts";
import { SECOND_ADMIN_ROLE_ID } from "./roleIds.ts";
import { toAssignStatement } from "./toAssignStatement.ts";
import { toRoleStatements } from "./toRoleStatements.ts";

export const TWO_ADMIN_SETUP = [
  ...FIRST_ADMIN_SETUP,
  ...toRoleStatements({ id: SECOND_ADMIN_ROLE_ID, name: "Second admins", codes: ["staff.view", "staff.roles"] }),
  toAssignStatement({ employeeId: MULTI_ID, roleId: SECOND_ADMIN_ROLE_ID }),
];
