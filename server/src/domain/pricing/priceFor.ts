import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { priceAt } from "../product/priceAt.ts";

type TPriceForOptions = { productId: Expression<string>; customerId: string | null; qty: Expression<number>; at: Date };

export const priceFor = ({ productId, customerId, qty, at }: TPriceForOptions) => {
  const eb = expressionBuilder<TDatabase, never>();

  const special = eb
    .selectFrom("customer_prices as special")
    .select("special.amount")
    .where("special.customer_id", "=", customerId)
    .where("special.product_id", "=", productId)
    .where("special.effective_from", "<=", at)
    .orderBy("special.effective_from", (order) => order.desc())
    .limit(1);

  const buyerType = eb.selectFrom("customers as buyer").select("buyer.customer_type").where("buyer.id", "=", customerId);

  const tiers = eb
    .selectFrom("price_tiers as tier")
    .distinctOn(["tier.customer_type", "tier.min_qty"])
    .select("tier.amount")
    .where("tier.product_id", "=", productId)
    .where("tier.effective_from", "<=", at)
    .where("tier.min_qty", "<=", qty)
    .where((tier) => tier.or([tier("tier.customer_type", "is", null), tier("tier.customer_type", "=", buyerType)]))
    .orderBy("tier.customer_type")
    .orderBy("tier.min_qty")
    .orderBy("tier.effective_from", (order) => order.desc());

  const lowestTier = eb.selectFrom(tiers.as("applied")).select((applied) => applied.fn.min("applied.amount").as("amount"));

  const regular = eb.selectFrom(priceAt(productId, at).as("base")).select((base) => base.fn<number | null>("least", ["base.amount", lowestTier]).as("amount"));

  return eb.fn.coalesce(special.$asScalar(), regular.$asScalar());
};
