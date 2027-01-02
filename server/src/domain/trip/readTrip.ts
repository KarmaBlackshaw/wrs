import type { TTripDetail } from "@wrs/contract/trip";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { tripNotFound } from "../../lib/errors/tripNotFound.ts";
import { selectDeliveries } from "../delivery/selectDeliveries.ts";
import { toDelivery } from "../delivery/toDelivery.ts";
import { readTripLines } from "./readTripLines.ts";
import { selectTrips } from "./selectTrips.ts";
import { toTrip } from "./toTrip.ts";

export const readTrip = async ({ trx, now }: Pick<TCtx, "trx" | "now">, id: string | null): Promise<TTripDetail> => {
  const row = await selectTrips(trx).where("t.id", "=", id).executeTakeFirst();

  if (!row) {
    throw tripNotFound();
  }

  const shortage = await trx
    .selectFrom("shortages")
    .select("id")
    .where("source", "=", "trip")
    .where("ref_id", "=", row.id)
    .where("dismissed_at", "is", null)
    .limit(1)
    .executeTakeFirst();

  const lines = await readTripLines({ trx, now }, row.id);
  const deliveries = await selectDeliveries(trx).where("d.trip_id", "=", row.id).orderBy("d.created_at").orderBy("d.id").execute();

  return { ...toTrip(row), hasShortage: Boolean(shortage), lines, deliveries: deliveries.map(toDelivery) };
};
