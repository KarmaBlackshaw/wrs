import { randomUUID } from "node:crypto";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { insertMovement } from "../container/insertMovement.ts";
import { recordDeposit } from "../deposit/recordDeposit.ts";
import { addStockEntry } from "../stock/addStockEntry.ts";
import type { TVoidRef } from "./lockVoidRecord.ts";
import type { TVoidTarget } from "./lockVoidTarget.ts";
import type { TVoidReversal } from "./prepareReversal.ts";

const VOID_TABLES = { delivery: "deliveries", walk_in_sale: "walk_in_sales", payment: "payments" } as const;

type TReverseVoidOptions = TVoidRef & { voidId: string; target: TVoidTarget; reversal: TVoidReversal };

export const reverseVoid = async (ctx: TCtx, { voidId, refType, refId, target, reversal }: TReverseVoidOptions) => {
  const { trx, actor, now } = ctx;
  const { movements, stockEntries, deposits, refund } = reversal;
  const source = { refType: "void", refId: voidId };

  await trx.updateTable(VOID_TABLES[refType]).set({ voided_at: now }).where("id", "=", refId).execute();

  for (const { type, containerType, qty, isFull, from, to, riderId, customerId } of movements) {
    await insertMovement(ctx, {
      type,
      containerType,
      qty,
      isFull,
      from: target.isTripBack && to === "rider" ? "station" : to,
      to: target.isTripBack && from === "rider" ? "station" : from,
      riderId: target.isTripBack ? undefined : (riderId ?? undefined),
      customerId: customerId ?? undefined,
      ...source,
    });
  }

  for (const { consumableId, qty } of stockEntries) {
    await addStockEntry(ctx, { consumableId, kind: "void", qty: -qty, ...source });
  }

  for (const { customerId, containerType, qty, amount, method, tripId, drawerSessionId } of deposits) {
    await recordDeposit(ctx, { customerId, kind: "refunded", method, tripId, drawerSessionId, lines: [{ containerType, qty, amount }], ...source });
  }

  if (refund) {
    await trx
      .insertInto("void_refunds")
      .values({
        id: randomUUID(),
        created_at: now,
        void_id: voidId,
        amount: refund.amount,
        method: refund.method,
        drawer_session_id: refund.drawerSessionId,
        created_by: actor.id,
      })
      .execute();
  }
};
