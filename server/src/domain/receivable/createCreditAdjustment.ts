import { randomUUID } from "node:crypto";
import type { TCreditAdjustment, TCreditAdjustmentCreate } from "@wrs/contract/receivable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { overBalance } from "../../lib/errors/overBalance.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { readCustomer } from "../customer/readCustomer.ts";

export const createCreditAdjustment = async (
  ctx: TCtx,
  { body: { id = randomUUID(), customerId, amount, reason } }: { body: TCreditAdjustmentCreate }
): Promise<TCreditAdjustment> => {
  const customer = await lockCustomer(ctx.trx, customerId, () => referenceNotFound({ message: "Customer not found.", field: "customerId" }));
  const { creditBalance } = await readCustomer(ctx, customer.id);

  if (amount < 0 && -amount > creditBalance) {
    throw overBalance({ message: "Adjustment is more than the customer owes.", customerId: customer.id, amount, creditBalance });
  }

  const { createdAt, ...adjustment } = await ctx.trx
    .insertInto("credit_adjustments")
    .values({ id, created_at: ctx.now, customer_id: customer.id, amount, reason, created_by: ctx.actor.id })
    .returning(["id", "customer_id as customerId", "amount", "reason", "created_by as createdBy", "created_at as createdAt"])
    .executeTakeFirstOrThrow();

  return { ...adjustment, createdAt: createdAt.toISOString() };
};
