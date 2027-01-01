import { randomUUID } from "node:crypto";
import type { TMaintenanceLogBody } from "@wrs/contract/maintenance";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockConsumable } from "../consumable/lockConsumable.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import { selectMaintenance } from "./selectMaintenance.ts";
import { toMaintenanceItem } from "./toMaintenanceItem.ts";

export const createMaintenanceLog = async (ctx: TCtx, { body: { consumableId, at, meterLiters } }: { body: TMaintenanceLogBody }) => {
  const { trx, actor, now } = ctx;
  const { replacedAt } = await trx.selectNoFrom(isoText(sql<Date>`date_trunc('milliseconds', ${at}::timestamptz)`).as("replacedAt")).executeTakeFirstOrThrow();
  const consumable = await lockConsumable(trx, consumableId);

  if (!consumable) {
    throw referenceNotFound({ message: "Consumable not found.", field: "consumableId" });
  }

  if (consumable.kind !== "maintenance") {
    throw new DomainError({ statusCode: 422, code: "validation", message: "Consumable is not a maintenance item.", details: { field: "consumableId" } });
  }

  const id = randomUUID();

  await trx
    .insertInto("maintenance_logs")
    .values({
      id,
      created_at: now,
      consumable_id: consumable.id,
      at: replacedAt,
      meter_liters: meterLiters,
      logged_by: actor.id,
    })
    .execute();

  await addStockEntry(ctx, { consumableId: consumable.id, kind: "maintenance", qty: -1, refType: "maintenance_log", refId: id });

  const row = await selectMaintenance(trx, now).where("item.consumableId", "=", consumable.id).executeTakeFirstOrThrow();

  return toMaintenanceItem(row);
};
