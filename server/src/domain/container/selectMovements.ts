import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { locationLabel } from "./locationLabel.ts";

export const selectMovements = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("container_movements as m")
    .leftJoin("employees as r", "r.id", "m.rider_id")
    .leftJoin("customers as c", "c.id", "m.customer_id")
    .innerJoin("employees as u", "u.id", "m.created_by")
    .select(({ ref }) => {
      const riderName = sql<string>`r.first_name || ' ' || r.last_name`;
      const customerName = sql<string>`c.first_name || ' ' || c.last_name`;

      return [
        "m.id",
        "m.type",
        "m.container_type as containerType",
        "m.qty",
        "m.full",
        "m.from_location as fromLocation",
        "m.to_location as toLocation",
        locationLabel({ kind: ref("m.from_location"), riderName, customerName }).as("fromLabel"),
        locationLabel({ kind: ref("m.to_location"), riderName, customerName }).as("toLabel"),
        "m.rider_id as riderId",
        "m.customer_id as customerId",
        "m.reason",
        "m.ref_type as refType",
        "m.ref_id as refId",
        "m.created_by as createdBy",
        sql<string>`u.first_name || ' ' || u.last_name`.as("createdByName"),
        isoText(ref("m.created_at")).as("createdAt"),
        isoText(ref("m.updated_at")).as("updatedAt"),
      ];
    });
