import { OWNER_ID } from "../../constants/employees.ts";
import type { TRace } from "../../types.ts";
import { WASHER_ID } from "./employeeIds.ts";
import { CUSTOM_ROLE_ID } from "./roleIds.ts";
import { toAccessCall } from "./toAccessCall.ts";
import { toRoleDeleteCall } from "./toRoleDeleteCall.ts";
import { toRoleStatements } from "./toRoleStatements.ts";

export const ASSIGN_BEFORE_DELETE_RACE: TRace = {
  name: "the role is assigned before it is deleted",
  setup: toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Analyst", codes: ["inventory.logs"] }),
  first: toAccessCall({ actorId: OWNER_ID, employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID, permissions: ["inventory.logs"] }),
  second: toRoleDeleteCall(CUSTOM_ROLE_ID),
};
