import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";

export const selectCounts = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("container_counts as k")
    .innerJoin("employees as u", "u.id", "k.created_by")
    .select((eb) => [
      "k.id",
      "k.date",
      "k.container_type as containerType",
      "k.full",
      "k.empty",
      "k.expected_full as expectedFull",
      "k.expected_empty as expectedEmpty",
      eb("k.full", "-", eb.ref("k.expected_full")).as("varianceFull"),
      eb("k.empty", "-", eb.ref("k.expected_empty")).as("varianceEmpty"),
      "k.created_by as createdBy",
      sql<string>`u.first_name || ' ' || u.last_name`.as("countedByName"),
      isoText(eb.ref("k.created_at")).as("createdAt"),
      isoText(eb.ref("k.updated_at")).as("updatedAt"),
    ]);
