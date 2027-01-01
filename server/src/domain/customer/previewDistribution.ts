import type { TDistributePreviewBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { riderHasCustomer } from "../../lib/errors/riderHasCustomer.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { assertDistributionRiders } from "./assertDistributionRiders.ts";
import { readDistributionCustomers } from "./readDistributionCustomers.ts";

export const previewDistribution = async (ctx: TCtx, { body }: { body: TDistributePreviewBody }) => {
  const customerIds = body.customerIds.map((customerId) => customerId.toLowerCase());
  const riderIds = body.riderIds.map((riderId) => riderId.toLowerCase());
  await assertDistributionRiders(ctx, { riderIds, field: "riderIds" });

  const rows = await ctx.trx
    .selectFrom("employees as e")
    .leftJoin("customers as c", "c.rider_id", "e.id")
    .select((eb) => ["e.id", "e.first_name as firstName", "e.last_name as lastName", eb.fn.count<number>("c.id").as("load")])
    .where("e.id", "in", riderIds)
    .groupBy("e.id")
    .execute();

  const riders = rows.toSorted((a, b) => riderIds.indexOf(a.id) - riderIds.indexOf(b.id));
  const customers = await readDistributionCustomers(ctx.trx, { customerIds, field: "customerIds" });

  return customers.map((customer) => {
    const [rider] = riders.filter(({ id }) => id !== customer.riderId).toSorted((a, b) => a.load - b.load);

    if (!rider) {
      throw riderHasCustomer({ field: "riderIds", riderId: customer.riderId, riderName: customer.riderName });
    }

    rider.load += 1;

    return {
      customerId: customer.id,
      customerName: customer.name,
      fromRiderName: customer.riderName,
      toRiderId: rider.id,
      toRiderName: toFullName(rider),
    };
  });
};
