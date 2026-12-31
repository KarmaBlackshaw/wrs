import type { TPermission } from "@wrs/contract/permission";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { readPermissionRows } from "./readPermissionRows.ts";
import { toEffectivePermissions } from "./toEffectivePermissions.ts";

export const readPermissionHolders = async (trx: Transaction<TDatabase>, permission: TPermission) => {
  const rowsByEmployee = await readPermissionRows(trx, "everyActive");

  return [...rowsByEmployee].filter(([, rows]) => toEffectivePermissions(rows).includes(permission)).map(([employeeId]) => employeeId);
};
