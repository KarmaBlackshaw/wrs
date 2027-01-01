import type { TCtx } from "../../lib/context/makeCtx.ts";
import { riderNotEligible } from "../../lib/errors/riderNotEligible.ts";
import { assertEligibleRiders } from "./assertEligibleRiders.ts";

export const assertDistributionRiders = async (
  { trx, actor }: Pick<TCtx, "trx" | "actor">,
  { riderIds, field }: { riderIds: readonly string[]; field: string }
) => {
  if (riderIds.includes(actor.id)) {
    throw riderNotEligible({ field, riderId: actor.id });
  }

  await assertEligibleRiders(trx, { riderIds, field });
};
