import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockCustomer } from "./lockCustomer.ts";
import { readCustomer } from "./readCustomer.ts";
import { recordOwnership } from "./recordOwnership.ts";
import { toReleaseEvent } from "./toReleaseEvent.ts";

export const releaseCustomer = async (ctx: TCtx, { id }: { id: string | null }) => {
  const { id: customerId } = await lockCustomer(ctx.trx, id);
  const customer = await readCustomer(ctx, customerId);

  if (!customer.riderId) {
    return customer;
  }

  const event = toReleaseEvent(customer, ctx.now);
  await ctx.trx.updateTable("customers").set({ rider_id: null }).where("id", "=", customerId).execute();
  await recordOwnership(ctx, { customerId, event, riderId: null });

  return readCustomer(ctx, customerId);
};
