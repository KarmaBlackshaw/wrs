import type { TCustomerType, TPriceTier } from "../pricing.ts";
import type { TPrice } from "../product.ts";
import { priceAt } from "./priceAt.ts";

type TPricePoint = Pick<TPrice, "amount" | "effectiveFrom">;
type TTierPoint = Pick<TPriceTier, "customerType" | "minQty" | "effectiveFrom"> & { amount: number | null };
type TSpecialPoint = { amount: number | null; effectiveFrom: string };

type TPriceForInput = {
  prices: TPricePoint[];
  tiers: TTierPoint[];
  specials: TSpecialPoint[];
  customerType: TCustomerType | undefined;
  qty: number;
  at: string;
};

export function priceFor({ prices, tiers, specials, customerType, qty, at }: TPriceForInput): number | undefined {
  let special: TSpecialPoint | undefined;

  for (const point of specials) {
    if (point.effectiveFrom <= at && (special == null || point.effectiveFrom > special.effectiveFrom)) {
      special = point;
    }
  }

  if (special?.amount != null) {
    return special.amount;
  }

  const base = priceAt(prices, at);

  if (base == null) {
    return undefined;
  }

  const latest = new Map<string, TTierPoint>();

  for (const tier of tiers) {
    const isApplicable = tier.effectiveFrom <= at && tier.minQty <= qty && (tier.customerType == null || tier.customerType === customerType);

    if (!isApplicable) {
      continue;
    }

    const key = `${tier.customerType ?? ""}:${tier.minQty}`;
    const held = latest.get(key);

    if (held == null || tier.effectiveFrom > held.effectiveFrom) {
      latest.set(key, tier);
    }
  }

  let best = base;

  for (const tier of latest.values()) {
    if (tier.amount != null && tier.amount < best) {
      best = tier.amount;
    }
  }

  return best;
}
