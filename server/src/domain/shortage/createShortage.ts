import { randomUUID } from "node:crypto";
import type { TShortage, TShortageBody } from "@wrs/contract/shortage";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockTrip } from "../trip/lockTrip.ts";

export const createShortage = async ({ trx, now }: TCtx, { body: { source, refId, cash, containers } }: { body: TShortageBody }): Promise<TShortage> => {
  if (cash === 0 && containers === 0) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "A shortage needs cash or containers.", details: { field: "cash" } });
  }

  const trip = await lockTrip(trx, refId, () => referenceNotFound({ message: "Trip not found.", field: "refId" }));

  if (trip.status !== "returned" && trip.status !== "reconciled") {
    throw new DomainError({
      statusCode: 409,
      code: "trip.not_returned",
      message: "A shortage can only be recorded on a received trip.",
      details: { status: trip.status },
    });
  }

  const existing = await trx
    .selectFrom("shortages")
    .select("id")
    .where("source", "=", source)
    .where("ref_id", "=", trip.id)
    .where("dismissed_at", "is", null)
    .orderBy("created_at")
    .orderBy("id")
    .limit(1)
    .executeTakeFirst();

  if (existing) {
    throw new DomainError({
      statusCode: 409,
      code: "conflict",
      message: "A shortage is already recorded for this trip.",
      details: { shortageId: existing.id },
    });
  }

  const id = randomUUID();

  await trx.insertInto("shortages").values({ id, created_at: now, employee_id: trip.riderId, source, ref_id: trip.id, cash, containers }).execute();

  const { createdAt, updatedAt, ...shortage } = await trx
    .selectFrom("shortages as s")
    .innerJoin("employees as e", "e.id", "s.employee_id")
    .select(({ ref }) => [
      "s.id",
      "s.employee_id as employeeId",
      sql<string>`${ref("e.first_name")} || ' ' || ${ref("e.last_name")}`.as("employeeName"),
      "s.ref_id as refId",
      "s.cash",
      "s.containers",
      "s.created_at as createdAt",
      "s.updated_at as updatedAt",
    ])
    .where("s.id", "=", id)
    .executeTakeFirstOrThrow();

  return {
    ...shortage,
    source,
    status: "pending",
    excludedRunId: null,
    exclusionReason: null,
    deductedRunId: null,
    dismissedAt: null,
    dismissReason: null,
    dismissedById: null,
    dismissedByName: null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};
