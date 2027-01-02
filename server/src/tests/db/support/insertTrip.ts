import { randomUUID } from "node:crypto";
import type { TTripStatus } from "@wrs/contract/trip";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export type TTripLineRow = { productId: string; loaded: number; returnedFull?: number; returnedEmpty?: number };

type TInsertTripOptions = {
  db: Kysely<TDatabase>;
  riderId: string;
  createdBy?: string;
  id?: string;
  status?: TTripStatus;
  loadedAt?: string;
  endedAt?: string;
  returnedAt?: string;
  cashRemitted?: number;
  receivedBy?: string;
  drawerSessionId?: string;
  reconciledBy?: string;
  reconciledAt?: string;
  createdAt?: string;
  updatedAt?: string;
  lines?: readonly TTripLineRow[];
};

export const insertTrip = async (options: TInsertTripOptions) => {
  const { db, riderId, createdBy = riderId, id = randomUUID(), status = "open", loadedAt = "2026-03-10T01:00:00.000Z", lines = [] } = options;
  const { endedAt, returnedAt, cashRemitted, receivedBy, drawerSessionId, reconciledBy, reconciledAt, createdAt = loadedAt, updatedAt = createdAt } = options;

  await db
    .insertInto("trips")
    .values({
      id,
      rider_id: riderId,
      created_by: createdBy,
      status,
      loaded_at: loadedAt,
      ended_at: endedAt,
      returned_at: returnedAt,
      cash_remitted: cashRemitted,
      received_by: receivedBy,
      received_drawer_session_id: drawerSessionId,
      reconciled_by: reconciledBy,
      reconciled_at: reconciledAt,
      created_at: createdAt,
      updated_at: updatedAt,
    })
    .execute();

  if (lines.length > 0) {
    await db
      .insertInto("trip_lines")
      .values(
        lines.map(({ productId, loaded, returnedFull, returnedEmpty }) => ({
          trip_id: id,
          product_id: productId,
          loaded,
          returned_full: returnedFull,
          returned_empty: returnedEmpty,
        }))
      )
      .execute();
  }

  return id;
};
