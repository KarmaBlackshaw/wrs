import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { maintenanceStatus } from "./maintenanceStatus.ts";
import { measureMaintenance } from "./measureMaintenance.ts";

export const selectMaintenance = (trx: Transaction<TDatabase>, asOf: Date) =>
  trx.selectFrom(measureMaintenance(asOf).as("item")).select(({ ref }) => [
    "item.consumableId",
    "item.name",
    "item.intervalLiters",
    "item.intervalDays",
    "item.lastAt",
    "item.litersSince",
    "item.daysSince",
    maintenanceStatus({
      lastAt: ref("item.lastAt"),
      litersSince: ref("item.litersSince"),
      daysSince: ref("item.daysSince"),
      intervalLiters: ref("item.intervalLiters"),
      intervalDays: ref("item.intervalDays"),
    }).as("status"),
  ]);
