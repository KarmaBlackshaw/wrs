import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { voidAlreadyVoided } from "../../lib/errors/voidAlreadyVoided.ts";
import { lockTrip } from "../trip/lockTrip.ts";
import { lockVoidRecord, type TVoidRef } from "./lockVoidRecord.ts";

export type TVoidTarget = Awaited<ReturnType<typeof lockVoidTarget>>;

export const lockVoidTarget = async (trx: Transaction<TDatabase>, ref: TVoidRef) => {
  const record = await lockVoidRecord(trx, ref);

  if (!record) {
    throw referenceNotFound({ message: "The record to void doesn't exist.", field: "refId" });
  }

  const { amount, paymentType, drawerSessionId, tripId, voidedAt } = record;
  const trip = tripId == null ? undefined : await lockTrip(trx, tripId);

  if (voidedAt) {
    throw voidAlreadyVoided();
  }

  return {
    amount,
    paymentType,
    drawerSessionId,
    tripReceivedSessionId: trip?.receivedDrawerSessionId ?? null,
    isTripBack: trip?.status === "returned" || trip?.status === "reconciled",
  };
};
