import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockCustomer } from "./lockCustomer.ts";
import { readCustomer } from "./readCustomer.ts";

export const approveCustomer = async (ctx: TCtx, { id }: { id: string | null }) => {
  const customer = await lockCustomer(ctx.trx, id);

  await ctx.trx.updateTable("customers").set({ status: "active" }).where("id", "=", customer.id).execute();

  return readCustomer(ctx, customer.id);
};
