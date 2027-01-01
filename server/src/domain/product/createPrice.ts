import type { TPriceCreate } from "@wrs/contract/product";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { lockProduct } from "./lockProduct.ts";

export const createPrice = async ({ trx }: TCtx, { product_id: productId, body }: { product_id: string | null; body: TPriceCreate }) => {
  const product = await lockProduct(trx, productId);

  const price = await trx
    .insertInto("prices")
    .values({
      product_id: product.id,
      amount: body.amount,
      effective_from: sql<Date>`date_trunc('milliseconds', ${body.effectiveFrom}::timestamptz)`,
    })
    .onConflict((conflict) => conflict.columns(["product_id", "effective_from"]).doUpdateSet((eb) => ({ amount: eb.ref("excluded.amount") })))
    .returning((eb) => ["product_id as productId", "amount", isoText(eb.ref("effective_from")).as("effectiveFrom")])
    .executeTakeFirstOrThrow();

  return price;
};
