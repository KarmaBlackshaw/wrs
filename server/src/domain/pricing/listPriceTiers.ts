import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { productNotFound } from "../../lib/errors/productNotFound.ts";

export const listPriceTiers = async ({ trx, now }: TCtx, { product_id: productId }: { product_id: string | null }) => {
  const product = await trx.selectFrom("products").select("id").where("id", "=", productId).executeTakeFirst();

  if (!product) {
    throw productNotFound(productId);
  }

  const tiers = await trx
    .selectFrom("price_tiers as listed")
    .select((eb) => [
      "listed.id",
      "listed.product_id as productId",
      "listed.customer_type as customerType",
      "listed.min_qty as minQty",
      eb.ref("listed.amount").$notNull().as("amount"),
      isoText(eb.ref("listed.effective_from")).as("effectiveFrom"),
    ])
    .where("listed.product_id", "=", product.id)
    .where("listed.amount", "is not", null)
    .where((eb) =>
      eb.or([
        eb("listed.effective_from", ">", now),
        eb(
          "listed.effective_from",
          "=",
          eb
            .selectFrom("price_tiers as current")
            .select((inner) => inner.fn.max("current.effective_from").as("effectiveFrom"))
            .whereRef("current.product_id", "=", "listed.product_id")
            .whereRef("current.customer_type", "is not distinct from", "listed.customer_type")
            .whereRef("current.min_qty", "=", "listed.min_qty")
            .where("current.effective_from", "<=", now)
        ),
      ])
    )
    .orderBy("listed.customer_type", (order) => order.asc().nullsFirst())
    .orderBy("listed.min_qty")
    .orderBy("listed.effective_from")
    .execute();

  return tiers;
};
