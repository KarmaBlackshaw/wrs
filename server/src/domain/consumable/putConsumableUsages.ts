import type { TUsagesPutBody } from "@wrs/contract/consumable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { consumableNotFound } from "../../lib/errors/consumableNotFound.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { lockConsumable } from "./lockConsumable.ts";
import { readConsumable } from "./readConsumable.ts";

export const putConsumableUsages = async ({ trx }: TCtx, { id, body: { usages } }: { id: string | null; body: TUsagesPutBody }) => {
  const consumable = await lockConsumable(trx, id);

  if (!consumable) {
    throw consumableNotFound(id);
  }

  const productIds = usages.map(({ productId }) => productId.toLowerCase());

  if (new Set(productIds).size !== productIds.length) {
    throw new DomainError({ statusCode: 422, code: "validation", message: "Each product can appear only once.", details: { field: "usages" } });
  }

  const products = await trx
    .selectFrom("products")
    .select("id")
    .where((eb) => eb("id", "=", eb.fn.any(eb.val(productIds))))
    .execute();

  const foundIds = new Set(products.map((product) => product.id));
  const missingIndex = productIds.findIndex((productId) => !foundIds.has(productId));

  if (missingIndex !== -1) {
    throw referenceNotFound({ message: "Product not found.", field: `usages.${missingIndex}.productId` });
  }

  await trx.deleteFrom("product_usages").where("consumable_id", "=", consumable.id).execute();

  if (usages.length > 0) {
    await trx
      .insertInto("product_usages")
      .values(usages.map(({ productId, qty }) => ({ product_id: productId, consumable_id: consumable.id, qty_per_unit: qty })))
      .execute();
  }

  return readConsumable(trx, consumable.id);
};
