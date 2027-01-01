import { randomUUID } from "node:crypto";
import type { TMeterReadingBody } from "@wrs/contract/maintenance";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { latestMeterLiters } from "./latestMeterLiters.ts";
import { selectMeterReadings } from "./selectMeterReadings.ts";
import { toMeterReading } from "./toMeterReading.ts";

export const createMeterReading = async ({ trx, actor, now }: TCtx, { body: { liters } }: { body: TMeterReadingBody }) => {
  await trx.selectFrom("meter_readings").select("id").orderBy("at", "desc").orderBy("created_at", "desc").orderBy("id", "desc").limit(1).forUpdate().execute();

  const { last } = await trx.selectNoFrom(latestMeterLiters().as("last")).executeTakeFirstOrThrow();

  if (last !== null && liters < last) {
    throw new DomainError({
      statusCode: 422,
      code: "meter.below_last",
      message: "Meter reading can't be lower than the last one.",
      details: { liters, last },
    });
  }

  const id = randomUUID();

  await trx.insertInto("meter_readings").values({ id, created_at: now, liters, at: now, logged_by: actor.id }).execute();

  const row = await selectMeterReadings(trx).where("m.id", "=", id).executeTakeFirstOrThrow();

  return toMeterReading(row);
};
