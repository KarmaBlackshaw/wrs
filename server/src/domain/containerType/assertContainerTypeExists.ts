import type { TContainerTypeCode } from "@wrs/contract/container";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { containerTypeReferenceNotFound } from "../../lib/errors/containerTypeReferenceNotFound.ts";

export const assertContainerTypeExists = async (trx: Transaction<TDatabase>, code: TContainerTypeCode) => {
  const containerType = await trx.selectFrom("container_types").select("code").where("code", "=", code).executeTakeFirst();

  if (!containerType) {
    throw containerTypeReferenceNotFound(code);
  }
};
