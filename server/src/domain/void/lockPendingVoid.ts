import { voidRefTypeSchema } from "@wrs/contract/void";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { requestAlreadyDecided } from "../../lib/errors/requestAlreadyDecided.ts";
import { voidNotFound } from "../../lib/errors/voidNotFound.ts";

export const lockPendingVoid = async (trx: Transaction<TDatabase>, id: string | null) => {
  const pending = await trx
    .selectFrom("voids")
    .select(["id", "ref_type as refType", "ref_id as refId", "requested_by as requestedBy", "status"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();

  if (!pending) {
    throw voidNotFound();
  }

  if (pending.status !== "pending") {
    throw requestAlreadyDecided(pending.status);
  }

  return { id: pending.id, refType: voidRefTypeSchema.parse(pending.refType), refId: pending.refId, requestedBy: pending.requestedBy };
};
