import { toActiveStatement } from "../../build/toActiveStatement.ts";
import { WASHER_ID } from "./employeeIds.ts";
import { toOverrideStatements } from "./toOverrideStatements.ts";

export const INACTIVE_ADMIN_SETUP = [
  toActiveStatement({ actorId: WASHER_ID, isActive: false }),
  ...toOverrideStatements({ employeeId: WASHER_ID, effect: "grant", codes: ["staff.roles"] }),
];
