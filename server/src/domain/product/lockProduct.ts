import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { productNotFound } from "../../lib/errors/productNotFound.ts";

export const lockProduct = async (trx: Transaction<TDatabase>, productId: string | null) => {
  const product = await trx
    .selectFrom("products")
    .select(["id", "name", "kind", "container_type as containerType", "parent_id as parentId", "variation_label as variationLabel"])
    .where("id", "=", productId)
    .forUpdate()
    .executeTakeFirst();

  if (!product) {
    throw productNotFound(productId);
  }

  return product;
};
