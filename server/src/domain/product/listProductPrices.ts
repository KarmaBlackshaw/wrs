import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { productNotFound } from "../../lib/errors/productNotFound.ts";

export const listProductPrices = async ({ trx }: TCtx, { product_id: productId }: { product_id: string | null }) => {
  const product = await trx.selectFrom("products").select("id").where("id", "=", productId).executeTakeFirst();

  if (!product) {
    throw productNotFound(productId);
  }

  const prices = await trx
    .selectFrom("prices")
    .select((eb) => ["product_id as productId", "amount", isoText(eb.ref("effective_from")).as("effectiveFrom")])
    .where("product_id", "=", product.id)
    .orderBy("effective_from", (order) => order.desc())
    .execute();

  return prices;
};
