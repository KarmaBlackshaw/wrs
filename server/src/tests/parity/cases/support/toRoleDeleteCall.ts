import type { TRaceCall } from "../../types.ts";
import { AS_OWNER } from "./asOwner.ts";

export const toRoleDeleteCall = (roleId: string): TRaceCall => ({ fn: "delete_role", args: { id: roleId }, ...AS_OWNER });
