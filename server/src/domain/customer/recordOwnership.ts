import { randomUUID } from "node:crypto";
import type { TOwnershipEvent } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";

type TOwnershipRecord = { customerId: string; event: TOwnershipEvent; riderId: string | null };

export const recordOwnership = async ({ trx, actor, now }: TCtx, { customerId, event, riderId }: TOwnershipRecord) => {
  await trx
    .insertInto("customer_ownerships")
    .values({ id: randomUUID(), customer_id: customerId, event, rider_id: riderId, by_employee_id: actor.id, created_at: now })
    .execute();
};
