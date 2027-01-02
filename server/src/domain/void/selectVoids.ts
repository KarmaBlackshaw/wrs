import { sql, type Transaction } from "kysely";
import { jsonObjectFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { saleLines } from "../sale/saleLines.ts";

export const selectVoids = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("voids as v")
    .innerJoin("employees as rb", "rb.id", "v.requested_by")
    .leftJoin("employees as ab", "ab.id", "v.approved_by")
    .select((eb) => [
      "v.id",
      "v.ref_type as refType",
      "v.ref_id as refId",
      "v.amount",
      saleLines(eb.ref("v.ref_id")).as("lines"),
      eb
        .case("v.ref_type")
        .when("delivery")
        .then(
          eb
            .selectFrom("deliveries as d")
            .innerJoin("customers as c", "c.id", "d.customer_id")
            .select(sql<string>`c.first_name || ' ' || c.last_name`.as("name"))
            .whereRef("d.id", "=", "v.ref_id")
        )
        .when("walk_in_sale")
        .then(
          eb
            .selectFrom("walk_in_sales as w")
            .innerJoin("customers as c", "c.id", "w.customer_id")
            .select(sql<string>`c.first_name || ' ' || c.last_name`.as("name"))
            .whereRef("w.id", "=", "v.ref_id")
        )
        .when("payment")
        .then(
          eb
            .selectFrom("payments as y")
            .innerJoin("customers as c", "c.id", "y.customer_id")
            .select(sql<string>`c.first_name || ' ' || c.last_name`.as("name"))
            .whereRef("y.id", "=", "v.ref_id")
        )
        .end()
        .as("customerName"),
      "v.reason",
      "v.requested_by as requestedById",
      sql<string>`${eb.ref("rb.first_name")} || ' ' || ${eb.ref("rb.last_name")}`.as("requestedByName"),
      "v.status",
      "v.approved_by as approvedById",
      sql<string | null>`${eb.ref("ab.first_name")} || ' ' || ${eb.ref("ab.last_name")}`.as("approvedByName"),
      "v.decided_at as decidedAt",
      "v.decision_reason as decisionReason",
      jsonObjectFrom(
        eb
          .selectFrom("void_refunds as f")
          .innerJoin("employees as fe", "fe.id", "f.created_by")
          .select(({ ref }) => [
            "f.id",
            "f.void_id as voidId",
            "f.amount",
            "f.method",
            "f.drawer_session_id as drawerSessionId",
            "f.created_by as createdBy",
            sql<string>`${ref("fe.first_name")} || ' ' || ${ref("fe.last_name")}`.as("createdByName"),
            isoText(ref("f.created_at")).as("createdAt"),
            isoText(ref("f.updated_at")).as("updatedAt"),
          ])
          .whereRef("f.void_id", "=", "v.id")
          .orderBy("f.created_at")
          .orderBy("f.id")
          .limit(1)
      ).as("refund"),
      "v.created_at as createdAt",
      "v.updated_at as updatedAt",
    ]);
