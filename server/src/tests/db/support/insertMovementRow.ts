import { randomUUID } from "node:crypto";
import type { TLocationKind, TMovementType } from "@wrs/contract/container";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

type TMovementRowOptions = {
  db: Kysely<TDatabase>;
  createdBy: string;
  type: TMovementType;
  containerType: string;
  qty: number;
  isFull: boolean;
  from: TLocationKind;
  to: TLocationKind;
  riderId?: string;
  customerId?: string;
  createdAt?: string;
};

export const insertMovementRow = async (options: TMovementRowOptions) => {
  const { db, createdBy, type, containerType, qty, isFull, from, to, riderId, customerId, createdAt = CREATED_AT } = options;

  await db
    .insertInto("container_movements")
    .values({
      id: randomUUID(),
      created_at: createdAt,
      type,
      container_type: containerType,
      qty,
      full: isFull,
      from_location: from,
      to_location: to,
      rider_id: riderId,
      customer_id: customerId,
      created_by: createdBy,
    })
    .execute();
};
