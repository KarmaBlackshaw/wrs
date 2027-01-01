import type { TPriceTierRemove } from "@wrs/contract/pricing";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { lockProduct } from "../product/lockProduct.ts";
import { toEffectiveFrom } from "./toEffectiveFrom.ts";

export const removePriceTier = async ({ trx, now }: TCtx, { product_id: productId, body }: { product_id: string | null; body: TPriceTierRemove }) => {
  const product = await lockProduct(trx, productId);
  const customerType = body.customerType ?? null;

  const version = await trx
    .selectFrom("price_tiers")
    .select("id")
    .where("product_id", "=", product.id)
    .where("customer_type", "is not distinct from", customerType)
    .where("min_qty", "=", body.minQty)
    .limit(1)
    .executeTakeFirst();

  if (!version) {
    throw new DomainError({ statusCode: 404, code: "not_found", message: "Price tier not found.", details: { productId: product.id } });
  }

  const removed = await trx
    .insertInto("price_tiers")
    .values({
      product_id: product.id,
      customer_type: customerType,
      min_qty: body.minQty,
      amount: null,
      effective_from: toEffectiveFrom(body.effectiveFrom, now),
    })
    .onConflict((conflict) => conflict.constraint("price_tiers_version_unique").doUpdateSet({ amount: null }))
    .returning(["product_id as productId", "customer_type as customerType", "min_qty as minQty"])
    .executeTakeFirstOrThrow();

  return removed;
};
