import { randomUUID } from "node:crypto";
import type { TPayment, TPaymentMethod } from "@wrs/contract/payment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { overBalance } from "../../lib/errors/overBalance.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockCustomer } from "../customer/lockCustomer.ts";
import { readCustomer } from "../customer/readCustomer.ts";
import { selectPayments } from "./selectPayments.ts";

type TPaymentPlace =
  | { source: "trip"; tripId: string; drawerSessionId?: undefined }
  | { source: "drawer"; drawerSessionId: string; tripId?: undefined }
  | { source: "owner"; tripId?: undefined; drawerSessionId?: undefined };

type TRecordPaymentOptions = { id?: string; customerId: string; amount: number; method: TPaymentMethod } & TPaymentPlace;

export const recordPayment = async (
  ctx: TCtx,
  { id = randomUUID(), customerId, amount, method, source, tripId, drawerSessionId }: TRecordPaymentOptions
): Promise<TPayment> => {
  const customer = await lockCustomer(ctx.trx, customerId, () => referenceNotFound({ message: "Customer not found.", field: "customerId" }));
  const { creditBalance } = await readCustomer(ctx, customer.id);

  if (amount > creditBalance) {
    throw overBalance({ message: "Payment is more than the customer owes.", customerId: customer.id, amount, creditBalance });
  }

  await ctx.trx
    .insertInto("payments")
    .values({
      id,
      created_at: ctx.now,
      customer_id: customer.id,
      amount,
      method,
      collected_by: ctx.actor.id,
      source,
      trip_id: tripId,
      drawer_session_id: drawerSessionId,
    })
    .execute();

  const payment = await selectPayments(ctx.trx).where("p.id", "=", id).executeTakeFirstOrThrow();

  return payment;
};
