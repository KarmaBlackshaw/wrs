import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { roleNotFound } from "../../lib/errors/roleNotFound.ts";

export const lockEditableRole = async (trx: Transaction<TDatabase>, roleId: string | null) => {
  const role = await trx.selectFrom("roles").select(["id", "builtin_key as builtinKey"]).where("id", "=", roleId).forUpdate().executeTakeFirst();

  if (!role) {
    throw roleNotFound();
  }

  if (role.builtinKey != null) {
    throw new DomainError({ statusCode: 409, code: "role.builtin", message: "Built-in roles can't be changed." });
  }

  return role.id;
};
