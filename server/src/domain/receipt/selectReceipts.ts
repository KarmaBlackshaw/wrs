import { sql, type Transaction } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";

export const selectReceipts = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("receipts as r")
    .leftJoin("receipt_businesses as b", "b.id", "r.business_id")
    .leftJoin("receipt_categories as c", "c.id", "r.category_id")
    .leftJoin("receipt_categories as p", "p.id", "c.parent_id")
    .innerJoin("employees as e", "e.id", "r.created_by")
    .select((eb) => [
      "r.id",
      "r.file_id as fileId",
      "r.business_id as businessId",
      "b.name as businessName",
      "r.category_id as categoryId",
      sql<string | null>`case when ${eb.ref("p.id")} is null then ${eb.ref("c.name")} else ${eb.ref("p.name")} || ' › ' || ${eb.ref("c.name")} end`.as(
        "categoryLabel"
      ),
      jsonArrayFrom(
        eb
          .selectFrom("receipt_tag_links as l")
          .innerJoin("receipt_tags as t", "t.id", "l.tag_id")
          .select(["t.id", "t.name"])
          .whereRef("l.receipt_id", "=", "r.id")
          .orderBy((tag) => tag.fn("lower", ["t.name"]))
          .orderBy("t.id")
      ).as("tags"),
      "r.merchant",
      "r.receipt_date as date",
      "r.total",
      "r.tax",
      "r.note",
      "r.created_by as createdBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "r.created_at as createdAt",
      "r.updated_at as updatedAt",
    ]);
