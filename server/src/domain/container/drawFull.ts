import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { insertMovement, type TInsertMovementOptions } from "./insertMovement.ts";
import { stationHoldings } from "./stationHoldings.ts";

type TDrawFullOptions = Omit<TInsertMovementOptions, "isFull" | "from" | "reason">;

export const drawFull = async (ctx: Pick<TCtx, "trx" | "actor" | "now">, options: TDrawFullOptions) => {
  const { containerType, qty, refType, refId } = options;

  const { full, empty } = await ctx.trx
    .selectFrom(stationHoldings().as("h"))
    .select(["h.full", "h.empty"])
    .where("h.containerType", "=", containerType)
    .executeTakeFirstOrThrow();

  const available = full + empty;

  if (qty > available) {
    throw new DomainError({
      statusCode: 422,
      code: "container.station_short",
      message: `Station holds only ${available} ${containerType} container(s).`,
      details: { containerType, available },
    });
  }

  if (qty > full) {
    await insertMovement(ctx, { type: "filled", containerType, qty: qty - full, isFull: true, from: "station", to: "station", refType, refId });
  }

  await insertMovement(ctx, { ...options, isFull: true, from: "station" });
};
