import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { containerTypeReferenceNotFound } from "../../lib/errors/containerTypeReferenceNotFound.ts";

export const lockContainerType = async (trx: Transaction<TDatabase>, code: string) => {
  const locked = await trx.selectFrom("container_types").select("code").where("code", "=", code).forUpdate().executeTakeFirst();

  if (!locked) {
    throw containerTypeReferenceNotFound(code);
  }
};
