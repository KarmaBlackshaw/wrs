import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { roleNotFound } from "../../lib/errors/roleNotFound.ts";
import { selectRoles } from "./selectRoles.ts";
import { toRole } from "./toRole.ts";

export const readRole = async (trx: Transaction<TDatabase>, roleId: string | null) => {
  const row = await selectRoles(trx).where("r.id", "=", roleId).executeTakeFirst();

  if (!row) {
    throw roleNotFound();
  }

  return toRole(row);
};
