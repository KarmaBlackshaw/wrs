import { randomUUID } from "node:crypto";
import type { TWaiverRequestCreate } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerReferenceNotFound } from "../../lib/errors/customerReferenceNotFound.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { readWaiverRequest } from "./readWaiverRequest.ts";

export const createWaiverRequest = async ({ trx, actor, now }: TCtx, { body }: { body: TWaiverRequestCreate }) => {
  const { id } = body;
  const customerId = body.customerId.toLowerCase();

  if (id) {
    const existing = await trx.selectFrom("approval_requests").select("id").where("id", "=", id).executeTakeFirst();

    if (existing) {
      return readWaiverRequest(trx, existing.id);
    }
  }

  await lockCustomer(trx, customerId, () => customerReferenceNotFound({ message: "The selected customer doesn't exist.", field: "customerId", customerId }));

  const pending = await trx
    .selectFrom("approval_requests")
    .select("id")
    .where("kind", "=", "waiver")
    .where("customer_id", "=", customerId)
    .where("status", "=", "pending")
    .orderBy("created_at")
    .orderBy("id")
    .limit(1)
    .executeTakeFirst();

  if (pending) {
    return readWaiverRequest(trx, pending.id);
  }

  const created = await trx
    .insertInto("approval_requests")
    .values({ id: id ?? randomUUID(), kind: "waiver", customer_id: customerId, requested_by: actor.id, status: "pending", created_at: now })
    .returning("id")
    .executeTakeFirstOrThrow();

  return readWaiverRequest(trx, created.id);
};
