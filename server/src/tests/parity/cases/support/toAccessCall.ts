import type { TRaceCall } from "../../types.ts";

type TAccessCallOptions = { actorId: string; employeeId: string; roleId: string; permissions: string[] };

export const toAccessCall = ({ actorId, employeeId, roleId, permissions }: TAccessCallOptions): TRaceCall => ({
  fn: "set_employee_access",
  args: { id: employeeId, body: { roleId, permissions } },
  actorId,
  workspace: "owner",
});
