import type { TEmployeeCreate } from "@wrs/contract/employee";
import { BUILTIN_ROLE_IDS } from "./builtinRoleIds.ts";

export const toEmployeeBody = ({ username, password }: { username: string; password: string }): TEmployeeCreate => ({
  firstName: "New",
  lastName: "Hire",
  username,
  password,
  roleId: BUILTIN_ROLE_IDS.washer,
  hireDate: "2026-01-05",
});
