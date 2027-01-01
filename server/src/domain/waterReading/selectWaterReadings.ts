import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { settingAt } from "../setting/settingAt.ts";

export const selectWaterReadings = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("water_readings as w")
    .innerJoin("employees as e", "e.id", "w.logged_by")
    .leftJoinLateral(
      (eb) => settingAt("water.tdsRangePpm", eb.ref("w.at")).as("tdsRange"),
      (join) => join.onTrue()
    )
    .select(({ ref }) => [
      "w.id",
      "w.tds",
      "w.ph",
      "w.at",
      sql<boolean>`coalesce(${ref("w.tds")} < (${ref("tdsRange.value")} ->> 'min')::numeric or ${ref("w.tds")} > (${ref("tdsRange.value")} ->> 'max')::numeric, false)`.as(
        "isOutOfRange"
      ),
      "w.logged_by as loggedBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "w.created_at as createdAt",
      "w.updated_at as updatedAt",
    ]);
