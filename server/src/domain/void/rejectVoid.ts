import type { TWaiverRequestRejectBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockPendingVoid } from "./lockPendingVoid.ts";
import { readVoid } from "./readVoid.ts";

export const rejectVoid = async ({ trx, actor, now }: TCtx, { id, body }: { id: string | null; body: TWaiverRequestRejectBody }) => {
  const { id: voidId } = await lockPendingVoid(trx, id);

  await trx
    .updateTable("voids")
    .set({ status: "rejected", decision_reason: body.reason, approved_by: actor.id, decided_at: now })
    .where("id", "=", voidId)
    .execute();

  return readVoid(trx, voidId);
};
