import type { TProductUpdate } from "@wrs/contract/product";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const assertProductNameFits = async (trx: Transaction<TDatabase>, { productId, body }: { productId: string; body: TProductUpdate }) => {
  if (body.variationLabel !== undefined) {
    throw new DomainError({ statusCode: 400, code: "validation", message: "Only a variation has a label.", details: { field: "variationLabel" } });
  }

  if (body.name === undefined) {
    return;
  }

  const overflowing = await trx
    .selectFrom("products")
    .select("id")
    .where("parent_id", "=", productId)
    .where(sql<boolean>`char_length(${body.name}::text || ' - ' || variation_label) > 255`)
    .limit(1)
    .executeTakeFirst();

  if (overflowing) {
    throw new DomainError({
      statusCode: 400,
      code: "validation",
      message: "The product name and a variation label are too long together.",
      details: { field: "name" },
    });
  }
};
