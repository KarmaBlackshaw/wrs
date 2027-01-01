import type { TCustomerWaiverBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockCustomer } from "./lockCustomer.ts";
import { readCustomer } from "./readCustomer.ts";

export const setCustomerDepositWaiver = async (ctx: TCtx, { id, body }: { id: string | null; body: TCustomerWaiverBody }) => {
  const customer = await lockCustomer(ctx.trx, id);

  await ctx.trx.updateTable("customers").set({ deposit_waived: body.waived }).where("id", "=", customer.id).execute();

  return readCustomer(ctx, customer.id);
};
