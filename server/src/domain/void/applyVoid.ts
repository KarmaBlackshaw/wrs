import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockPendingVoid } from "./lockPendingVoid.ts";
import { lockVoidTarget } from "./lockVoidTarget.ts";
import { prepareReversal } from "./prepareReversal.ts";
import { readVoid } from "./readVoid.ts";
import { reverseVoid } from "./reverseVoid.ts";

export const applyVoid = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { trx, actor, now } = ctx;
  const { id: voidId, refType, refId, requestedBy } = await lockPendingVoid(trx, id);
  const target = await lockVoidTarget(trx, { refType, refId });
  const reversal = await prepareReversal(trx, { refType, refId, target, requestedBy });

  await trx.updateTable("voids").set({ status: "approved", approved_by: actor.id, decided_at: now }).where("id", "=", voidId).execute();
  await reverseVoid(ctx, { voidId, refType, refId, target, reversal });

  return readVoid(trx, voidId);
};
