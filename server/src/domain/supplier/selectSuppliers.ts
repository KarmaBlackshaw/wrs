import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectSuppliers = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("suppliers as s")
    .select([
      "s.id",
      "s.name",
      "s.contact_name as contactName",
      "s.phone",
      "s.email",
      "s.terms",
      "s.active",
      "s.created_at as createdAt",
      "s.updated_at as updatedAt",
    ]);
