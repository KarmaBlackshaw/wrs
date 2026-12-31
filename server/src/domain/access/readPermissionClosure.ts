import { permissionSchema, type TPermission } from "@wrs/contract/permission";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { toEffectivePermissions } from "./toEffectivePermissions.ts";

export const readPermissionClosure = async (trx: Transaction<TDatabase>, codes: readonly TPermission[]) => {
  const found = await trx.selectFrom("permissions").select(["code", "implies"]).orderBy("sort_order").execute();

  const rows = found.map(({ code, implies }) => {
    const permission = permissionSchema.parse(code);

    return { code: permission, implies: permissionSchema.nullable().parse(implies), isFromRole: codes.includes(permission), effect: null };
  });

  return toEffectivePermissions(rows);
};
