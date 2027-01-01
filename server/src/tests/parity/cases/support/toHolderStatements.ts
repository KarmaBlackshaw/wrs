import { WASHER_ID } from "./employeeIds.ts";
import { HOLDER_ROLE_ID } from "./attachmentIds.ts";
import { toAssignStatement } from "./toAssignStatement.ts";
import { toRoleStatements } from "./toRoleStatements.ts";

export const toHolderStatements = (codes: readonly string[]) => [
  ...toRoleStatements({ id: HOLDER_ROLE_ID, name: "Holder", codes }),
  toAssignStatement({ employeeId: WASHER_ID, roleId: HOLDER_ROLE_ID }),
];
