import type { TContainerTypeCode } from "@wrs/contract/container";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const assertContainerTypeExists = async (trx: Transaction<TDatabase>, code: TContainerTypeCode) => {
  const containerType = await trx.selectFrom("container_types").select("code").where("code", "=", code).executeTakeFirst();

  if (!containerType) {
    throw new DomainError({
      statusCode: 422,
      code: "reference.not_found",
      message: `Container type ${code} does not exist.`,
      details: { field: "containerType" },
    });
  }
};
