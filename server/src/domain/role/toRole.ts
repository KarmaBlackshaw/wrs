import { permissionSchema } from "@wrs/contract/permission";
import type { selectRoles } from "./selectRoles.ts";

type TRoleRow = Awaited<ReturnType<ReturnType<typeof selectRoles>["executeTakeFirstOrThrow"]>>;

export const toRole = ({ id, name, builtinKey, codes, employeeCount, createdAt, updatedAt }: TRoleRow) => {
  const permissions = codes.map((code) => permissionSchema.parse(code));

  return {
    id,
    name,
    isBuiltin: builtinKey != null,
    permissions,
    permissionCount: permissions.length,
    employeeCount,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};
