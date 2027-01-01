import { randomUUID } from "node:crypto";
import type { TMovementCreate } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockContainerType } from "../containerType/lockContainerType.ts";
import { insertMovement } from "./insertMovement.ts";
import { selectMovements } from "./selectMovements.ts";
import { stationHoldings } from "./stationHoldings.ts";

export const createMovement = async (ctx: TCtx, { body: { type, containerType, qty, full, reason } }: { body: TMovementCreate }) => {
  const { trx } = ctx;
  const isIntake = type === "purchased";
  await lockContainerType(trx, containerType);

  if (!isIntake) {
    const held = await trx
      .selectFrom(stationHoldings().as("h"))
      .select(["h.full", "h.empty"])
      .where("h.containerType", "=", containerType)
      .executeTakeFirstOrThrow();

    const available = full ? held.full : held.empty;

    if (qty > available) {
      throw new DomainError({
        statusCode: 422,
        code: "validation",
        message: `Station holds only ${available} ${full ? "full" : "empty"} ${containerType} container(s).`,
        details: { field: "qty", available },
      });
    }
  }

  const id = await insertMovement(ctx, {
    type,
    containerType,
    qty,
    isFull: full,
    from: isIntake ? "external" : "station",
    to: isIntake ? "station" : "external",
    refType: "manual",
    refId: randomUUID(),
    reason,
  });

  const movement = await selectMovements(trx).where("m.id", "=", id).executeTakeFirstOrThrow();

  return movement;
};
