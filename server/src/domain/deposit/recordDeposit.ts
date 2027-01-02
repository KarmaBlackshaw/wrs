import { randomUUID } from "node:crypto";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { TCtx } from "../../lib/context/makeCtx.ts";

type TDepositLine = { containerType: string; qty: number; amount: number };

type TRecordDepositOptions = { customerId: string; refType: string; refId: string; lines: readonly TDepositLine[] } & (
  | { kind: "waived"; method?: undefined; drawerSessionId?: undefined; tripId?: undefined }
  | { kind: "collected"; method: TPaymentMethod; drawerSessionId: string; tripId?: undefined }
  | { kind: "refunded"; method: TPaymentMethod | null; drawerSessionId: string | null; tripId?: string | null }
);

export const recordDeposit = async (
  { trx, actor, now }: Pick<TCtx, "trx" | "actor" | "now">,
  { customerId, kind, method, drawerSessionId, tripId, refType, refId, lines }: TRecordDepositOptions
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
        method,
        drawer_session_id: drawerSessionId,
        trip_id: tripId,
        ref_type: refType,
        ref_id: refId,
        created_by: actor.id,
        created_at: now,
      }))
    )
    .execute();
};
