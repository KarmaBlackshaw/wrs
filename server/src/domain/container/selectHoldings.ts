import { sql, type Expression, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { containerHoldings } from "./containerHoldings.ts";
import { locationLabel } from "./locationLabel.ts";

export const selectHoldings = (trx: Transaction<TDatabase>, asOf?: Expression<Date>) => {
  const label = locationLabel({
    kind: sql.ref("h.locationKind"),
    riderName: sql<string>`r.first_name || ' ' || r.last_name`,
    customerName: sql<string>`c.first_name || ' ' || c.last_name`,
  });

  return trx
    .selectFrom(containerHoldings(asOf).as("h"))
    .leftJoin("employees as r", "r.id", "h.locationId")
    .leftJoin("customers as c", "c.id", "h.locationId")
    .select(["h.locationKind", "h.locationId", label.as("label"), "h.containerType", "h.full", "h.empty"])
    .where((eb) => eb.or([eb("h.full", "<>", 0), eb("h.empty", "<>", 0)]))
    .orderBy((eb) => eb.cast<string>("h.locationKind", "text"))
    .orderBy(label, (order) => order.collate("und-x-icu"))
    .orderBy("h.containerType")
    .orderBy("h.locationId");
};
