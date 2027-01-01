import type { TProductUpdate } from "@wrs/contract/product";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { assertContainerTypeExists } from "../containerType/assertContainerTypeExists.ts";
import { assertProductNameFits } from "./assertProductNameFits.ts";
import { lockProduct } from "./lockProduct.ts";
import { readProduct } from "./readProduct.ts";
import { toVariationUpdate } from "./toVariationUpdate.ts";

export const updateProduct = async ({ trx, now }: TCtx, { id, body }: { id: string | null; body: TProductUpdate }) => {
  const product = await lockProduct(trx, id);

  if (body.containerType != null) {
    await assertContainerTypeExists(trx, body.containerType);
  }

  const { parentId, variationLabel } = product;

  const variation =
    parentId != null && variationLabel != null ? await toVariationUpdate(trx, { variation: { id: product.id, parentId, variationLabel }, body }) : undefined;

  if (!variation) {
    await assertProductNameFits(trx, { productId: product.id, body });
  }

  if (Object.keys(body).length > 0) {
    await trx
      .updateTable("products")
      .set({
        name: variation ? variation.name : body.name,
        variation_label: variation?.variationLabel,
        kind: body.kind,
        container_type: body.containerType,
        active: body.active,
      })
      .where("id", "=", product.id)
      .execute();
  }

  if (!variation && body.name !== undefined) {
    await trx
      .updateTable("products")
      .set({ name: sql<string>`${body.name}::text || ' - ' || variation_label` })
      .where("parent_id", "=", product.id)
      .execute();
  }

  return readProduct({ trx, now }, product.id);
};
