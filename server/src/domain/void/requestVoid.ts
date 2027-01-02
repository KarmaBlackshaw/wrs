import { randomUUID } from "node:crypto";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { voidAlreadyVoided } from "../../lib/errors/voidAlreadyVoided.ts";
import { readSettingAt } from "../setting/readSettingAt.ts";
import type { TVoidRef } from "./lockVoidRecord.ts";
import { lockVoidTarget } from "./lockVoidTarget.ts";
import { prepareReversal } from "./prepareReversal.ts";
import { readVoid } from "./readVoid.ts";
import { reverseVoid } from "./reverseVoid.ts";

type TRequestVoidOptions = TVoidRef & { reason: string; isThresholdBypassed?: boolean };

export const requestVoid = async (ctx: TCtx, { refType, refId, reason, isThresholdBypassed = false }: TRequestVoidOptions) => {
  const { trx, actor, now } = ctx;
  const target = await lockVoidTarget(trx, { refType, refId });

  const pending = await trx
    .selectFrom("voids")
    .select("id")
    .where("ref_type", "=", refType)
    .where("ref_id", "=", refId)
    .where("status", "=", "pending")
    .limit(1)
    .executeTakeFirst();

  if (pending) {
    throw voidAlreadyVoided();
  }

  const threshold = await readSettingAt(trx, { key: "void.approvalThreshold", at: now });
  const isApplied = isThresholdBypassed || target.amount < threshold;
  const voidId = randomUUID();
  const reversal = isApplied ? await prepareReversal(trx, { refType, refId, target, requestedBy: actor.id }) : undefined;

  await trx
    .insertInto("voids")
    .values({
      id: voidId,
      created_at: now,
      ref_type: refType,
      ref_id: refId,
      reason,
      amount: target.amount,
      requested_by: actor.id,
      status: isApplied ? "approved" : "pending",
      approved_by: isApplied ? actor.id : null,
      decided_at: isApplied ? now : null,
    })
    .execute();

  if (reversal) {
    await reverseVoid(ctx, { voidId, refType, refId, target, reversal });
  }

  return readVoid(trx, voidId);
};
