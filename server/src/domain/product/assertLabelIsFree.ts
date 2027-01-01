import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const assertLabelIsFree = async (
  trx: Transaction<TDatabase>,
  { parentId, label, field, exceptId }: { parentId: string; label: string; field: "label" | "variationLabel"; exceptId?: string }
) => {
  const taken = await trx
    .selectFrom("products")
    .select("id")
    .where((eb) =>
      eb.and([eb("parent_id", "=", parentId), sql<boolean>`lower(variation_label) = lower(${label}::text)`, ...(exceptId ? [eb("id", "!=", exceptId)] : [])])
    )
    .limit(1)
    .executeTakeFirst();

  if (taken) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "This product already has a variation with that label.",
      details: { field },
    });
  }
};
