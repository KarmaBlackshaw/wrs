import type { TEmployee } from "@wrs/contract/employee";
import type { selectEmployees } from "./selectEmployees.ts";

type TEmployeeRow = Awaited<ReturnType<ReturnType<typeof selectEmployees>["executeTakeFirstOrThrow"]>>;

export const toEmployee = ({ roleId, roleName, createdAt, updatedAt, ...employee }: TEmployeeRow): TEmployee => ({
  ...employee,
  role: { id: roleId, name: roleName },
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
