import { randomUUID } from "node:crypto";
import type { TProductVariationCreate } from "@wrs/contract/product";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { assertLabelIsFree } from "./assertLabelIsFree.ts";
import { lockProduct } from "./lockProduct.ts";
import { readProduct } from "./readProduct.ts";
import { toVariationName } from "./toVariationName.ts";

export const createVariation = async ({ trx, now }: TCtx, { product_id: productId, body }: { product_id: string | null; body: TProductVariationCreate }) => {
  const parent = await lockProduct(trx, productId);

  if (parent.parentId != null) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "A variation can't have its own variations.",
      details: { field: "productId" },
    });
  }

  const name = toVariationName({ productName: parent.name, label: body.label, field: "label" });
  await assertLabelIsFree(trx, { parentId: parent.id, label: body.label, field: "label" });

  const id = randomUUID();

  await trx
    .insertInto("products")
    .values({
      id,
      created_at: now,
      name,
      kind: parent.kind,
      container_type: parent.containerType,
      parent_id: parent.id,
      variation_label: body.label,
    })
    .execute();

  await trx.insertInto("prices").values({ product_id: id, amount: body.price, effective_from: now }).execute();

  await trx
    .insertInto("product_usages")
    .columns(["product_id", "consumable_id", "qty_per_unit"])
    .expression((eb) =>
      eb
        .selectFrom("product_usages")
        .select([sql<string>`${id}::uuid`.as("product_id"), "consumable_id", "qty_per_unit"])
        .where("product_id", "=", parent.id)
    )
    .execute();

  return readProduct({ trx, now }, id);
};
