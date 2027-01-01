import { randomUUID } from "node:crypto";
import type { TCtx } from "../../lib/context/makeCtx.ts";

type TDepositLine = { containerType: string; qty: number; amount: number };

type TRecordDepositOptions = {
  customerId: string;
  kind: "waived";
  refType: string;
  refId: string;
  lines: readonly TDepositLine[];
};

export const recordDeposit = async (
  { trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">,
  { customerId, kind, refType, refId, lines }: TRecordDepositOptions
) => {
  if (lines.length === 0) {
    return;
  }

  await trx
    .insertInto("deposit_entries")
    .values(
      lines.map(({ containerType, qty, amount }) => ({
        id: randomUUID(),
        customer_id: customerId,
        container_type: containerType,
        qty,
        amount,
        kind,
        ref_type: refType,
        ref_id: refId,
        created_by: actor.id,
        created_at: now,
      }))
    )
    .execute();
};
