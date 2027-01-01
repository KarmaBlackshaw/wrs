import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const selectMeterReadings = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("meter_readings as m")
    .innerJoin("employees as e", "e.id", "m.logged_by")
    .select([
      "m.id",
      "m.liters",
      "m.at",
      "m.logged_by as loggedBy",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "m.created_at as createdAt",
      "m.updated_at as updatedAt",
    ]);
