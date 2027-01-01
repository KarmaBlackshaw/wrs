import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectProducts } from "./selectProducts.ts";
import { toProduct } from "./toProduct.ts";

export const readProduct = async (ctx: Pick<TCtx, "trx" | "now">, productId: string) => {
  const row = await selectProducts(ctx).where("p.id", "=", productId).executeTakeFirstOrThrow();

  return toProduct(row);
};
