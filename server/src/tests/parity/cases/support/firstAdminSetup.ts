import { OWNER_ID } from "../../constants/employees.ts";
import { FIRST_ADMIN_ROLE_ID } from "./roleIds.ts";
import { toAssignStatement } from "./toAssignStatement.ts";
import { toRoleStatements } from "./toRoleStatements.ts";

export const FIRST_ADMIN_SETUP = [
  ...toRoleStatements({ id: FIRST_ADMIN_ROLE_ID, name: "First admins", codes: ["staff.view", "staff.roles"] }),
  toAssignStatement({ employeeId: OWNER_ID, roleId: FIRST_ADMIN_ROLE_ID }),
];
