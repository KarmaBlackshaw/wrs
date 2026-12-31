import type { TMe } from "@wrs/contract/auth";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { readPermissionRows } from "./readPermissionRows.ts";
import { toEffectivePermissions } from "./toEffectivePermissions.ts";
import { toWorkspaces } from "./toWorkspaces.ts";

export const readPermissions = async (trx: Transaction<TDatabase>, employeeId: string): Promise<Pick<TMe, "permissions" | "workspaces">> => {
  const rowsByEmployee = await readPermissionRows(trx, { employeeId });
  const [rows = []] = rowsByEmployee.values();

  const permissions = toEffectivePermissions(rows);
  const workspaces = toWorkspaces(rows.filter(({ code }) => permissions.includes(code)).map(({ workspace }) => workspace));

  return { permissions, workspaces };
};
