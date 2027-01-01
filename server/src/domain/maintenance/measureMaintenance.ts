import { expressionBuilder, sql } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { manilaDate } from "../../lib/dates/manilaDate.ts";
import { latestMeterLiters } from "../meterReading/latestMeterLiters.ts";

export const measureMaintenance = (asOf: Date) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("consumables as c")
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom("maintenance_logs as l")
          .select(["l.at", "l.meter_liters"])
          .whereRef("l.consumable_id", "=", "c.id")
          .where("l.at", "<=", asOf)
          .orderBy("l.at", "desc")
          .orderBy("l.created_at", "desc")
          .orderBy("l.id", "desc")
          .limit(1)
          .as("last"),
      (join) => join.onTrue()
    )
    .select(({ ref }) => {
      const lastAt = ref("last.at");

      return [
        "c.id as consumableId",
        "c.name",
        "c.interval_liters as intervalLiters",
        "c.interval_days as intervalDays",
        "c.created_at as createdAt",
        lastAt.as("lastAt"),
        sql<number | null>`case when ${lastAt} is not null then greatest(0, coalesce(${latestMeterLiters(asOf)}, 0) - ${ref("last.meter_liters")}) end`.as(
          "litersSince"
        ),
        sql<number | null>`case when ${lastAt} is not null then greatest(0, ${manilaDate(asOf)} - ${manilaDate(sql<Date>`${lastAt}`)}) end`.as("daysSince"),
      ];
    })
    .where("c.kind", "=", "maintenance");
