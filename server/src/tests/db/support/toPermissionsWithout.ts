import { permissionSchema, type TPermission } from "@wrs/contract/permission";
import { PERMISSION_IMPLIES } from "@wrs/contract/rules/permissions";

export const toPermissionsWithout = (code: TPermission) =>
  permissionSchema.options.filter((candidate) => candidate !== code && PERMISSION_IMPLIES[candidate] !== code);
