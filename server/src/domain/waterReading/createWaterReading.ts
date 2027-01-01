import { randomUUID } from "node:crypto";
import type { TWaterReadingBody } from "@wrs/contract/water";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectWaterReadings } from "./selectWaterReadings.ts";
import { toWaterReading } from "./toWaterReading.ts";

export const createWaterReading = async ({ trx, actor, now }: TCtx, { body: { tds, ph } }: { body: TWaterReadingBody }) => {
  const id = randomUUID();

  await trx
    .insertInto("water_readings")
    .values({ id, created_at: now, tds, ph: ph ?? null, at: now, logged_by: actor.id })
    .execute();

  const row = await selectWaterReadings(trx).where("w.id", "=", id).executeTakeFirstOrThrow();

  return toWaterReading(row);
};
