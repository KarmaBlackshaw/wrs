import type { TWaiverRequestRejectBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockPendingWaiverRequest } from "./lockPendingWaiverRequest.ts";
import { readWaiverRequest } from "./readWaiverRequest.ts";

export const rejectWaiverRequest = async ({ trx, actor, now }: TCtx, { id, body }: { id: string | null; body: TWaiverRequestRejectBody }) => {
  const request = await lockPendingWaiverRequest(trx, id);

  await trx
    .updateTable("approval_requests")
    .set({ status: "rejected", decision_reason: body.reason, decided_by: actor.id, decided_at: now })
    .where("id", "=", request.id)
    .execute();

  return readWaiverRequest(trx, request.id);
};
