import type { TPriceTierSet } from "@wrs/contract/pricing";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { lockProduct } from "../product/lockProduct.ts";
import { toEffectiveFrom } from "./toEffectiveFrom.ts";

export const setPriceTier = async ({ trx, now }: TCtx, { product_id: productId, body }: { product_id: string | null; body: TPriceTierSet }) => {
  const product = await lockProduct(trx, productId);

  const tier = await trx
    .insertInto("price_tiers")
    .values({
      product_id: product.id,
      customer_type: body.customerType,
      min_qty: body.minQty,
      amount: body.amount,
      effective_from: toEffectiveFrom(body.effectiveFrom, now),
    })
    .onConflict((conflict) => conflict.constraint("price_tiers_version_unique").doUpdateSet((eb) => ({ amount: eb.ref("excluded.amount") })))
    .returning((eb) => [
      "id",
      "product_id as productId",
      "customer_type as customerType",
      "min_qty as minQty",
      eb.ref("amount").$notNull().as("amount"),
      isoText(eb.ref("effective_from")).as("effectiveFrom"),
    ])
    .executeTakeFirstOrThrow();

  return tier;
};
