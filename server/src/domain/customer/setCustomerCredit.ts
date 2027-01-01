import type { TCustomerCreditBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockCustomer } from "./lockCustomer.ts";
import { readCustomer } from "./readCustomer.ts";

export const setCustomerCredit = async (ctx: TCtx, { id, body }: { id: string | null; body: TCustomerCreditBody }) => {
  const customer = await lockCustomer(ctx.trx, id);

  await ctx.trx.updateTable("customers").set({ credit_enabled: body.enabled, credit_limit: body.limitOverride }).where("id", "=", customer.id).execute();

  return readCustomer(ctx, customer.id);
};
