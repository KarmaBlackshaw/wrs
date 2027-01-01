import type { TDistributeCommit } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { riderHasCustomer } from "../../lib/errors/riderHasCustomer.ts";
import { assertDistributionRiders } from "./assertDistributionRiders.ts";
import { readDistributionCustomers } from "./readDistributionCustomers.ts";
import { recordOwnership } from "./recordOwnership.ts";

export const commitDistribution = async (ctx: TCtx, { body }: { body: TDistributeCommit }) => {
  const assignments = body.assignments.map(({ customerId, riderId }) => ({ customerId: customerId.toLowerCase(), riderId: riderId.toLowerCase() }));
  const customerIds = assignments.map(({ customerId }) => customerId);
  await assertDistributionRiders(ctx, { riderIds: assignments.map(({ riderId }) => riderId), field: "assignments" });

  await ctx.trx.selectFrom("customers").select("id").where("id", "in", customerIds).orderBy("id").forUpdate().execute();
  const customers = await readDistributionCustomers(ctx.trx, { customerIds, field: "assignments" });
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));

  for (const { customerId, riderId } of assignments) {
    const customer = customerById.get(customerId);

    if (customer?.riderId === riderId) {
      throw riderHasCustomer({ field: "assignments", riderId, riderName: customer.riderName });
    }

    await ctx.trx.updateTable("customers").set({ rider_id: riderId }).where("id", "=", customerId).execute();
    await recordOwnership(ctx, { customerId, event: customer?.riderId ? "reassigned" : "assigned", riderId });
  }

  return null;
};
