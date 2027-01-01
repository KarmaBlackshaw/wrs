import { randomUUID } from "node:crypto";
import type { TProductCreate } from "@wrs/contract/product";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { assertContainerTypeExists } from "../containerType/assertContainerTypeExists.ts";
import { readProduct } from "./readProduct.ts";

export const createProduct = async ({ trx, now }: TCtx, { body }: { body: TProductCreate }) => {
  if (body.containerType !== undefined) {
    await assertContainerTypeExists(trx, body.containerType);
  }

  const id = randomUUID();

  await trx
    .insertInto("products")
    .values({ id, created_at: now, name: body.name, kind: body.kind, container_type: body.containerType ?? null })
    .execute();

  await trx.insertInto("prices").values({ product_id: id, amount: body.price, effective_from: now }).execute();

  return readProduct({ trx, now }, id);
};
