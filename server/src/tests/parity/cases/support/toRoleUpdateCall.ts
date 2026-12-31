import type { TJsonObject, TRaceCall } from "../../types.ts";

export const toRoleUpdateCall = ({ actorId, roleId, body }: { actorId: string; roleId: string; body: TJsonObject }): TRaceCall => ({
  fn: "update_role",
  args: { id: roleId, body },
  actorId,
  workspace: "owner",
});
