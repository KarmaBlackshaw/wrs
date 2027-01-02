import { randomUUID } from "node:crypto";
import type { TMovementType } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";

type TMovementPlace = "station" | "external" | "customer" | "rider";

export type TInsertMovementOptions = {
  type: TMovementType;
  containerType: string;
  qty: number;
  isFull: boolean;
  from: TMovementPlace;
  to: TMovementPlace;
  customerId?: string;
  riderId?: string;
  refType: string;
  refId: string;
  reason?: string;
};

export const insertMovement = async (
  { trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">,
  { type, containerType, qty, isFull, from, to, customerId, riderId, refType, refId, reason }: TInsertMovementOptions
) => {
  const id = randomUUID();

  await trx
    .insertInto("container_movements")
    .values({
      id,
      created_at: now,
      type,
      container_type: containerType,
      qty,
      full: isFull,
      from_location: from,
      to_location: to,
      customer_id: customerId,
      rider_id: riderId,
      ref_type: refType,
      ref_id: refId,
      reason,
      created_by: actor.id,
    })
    .execute();

  return id;
};
