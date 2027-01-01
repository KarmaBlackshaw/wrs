import { idSchema } from "@wrs/contract/common";
import { purchaseCostSchema, purchaseQtySchema } from "@wrs/contract/purchaseOrder";
import type { Transaction } from "kysely";
import { z } from "zod";
import type { TDatabase } from "../../db/createDb.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { invalidLine } from "../../lib/errors/invalidLine.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

const lineShapeSchema = z
  .object({ productId: z.unknown().optional(), consumableId: z.unknown().optional(), qty: purchaseQtySchema, unitCost: purchaseCostSchema })
  .refine((line) => (line.productId == null) !== (line.consumableId == null));

export const readPurchaseLines = async (trx: Transaction<TDatabase>, rawLines: readonly unknown[]) => {
  const lines: { productId: string | null; consumableId: string | null; qty: number; unitCost: number }[] = [];

  for (const [index, rawLine] of rawLines.entries()) {
    const shape = lineShapeSchema.safeParse(rawLine);

    if (!shape.success) {
      throw invalidLine({ index });
    }

    const { productId, consumableId, qty, unitCost } = shape.data;
    const itemId = idSchema.safeParse(productId ?? consumableId);

    if (!itemId.success) {
      throw invalidField("lines");
    }

    if (productId != null) {
      const product = await trx.selectFrom("products").select("container_type as containerType").where("id", "=", itemId.data).executeTakeFirst();

      if (!product) {
        throw referenceNotFound({ message: "Product not found.", field: "lines", index });
      }

      if (product.containerType !== null && !Number.isInteger(qty)) {
        throw invalidLine({ index, message: "Containers are ordered in whole units." });
      }

      lines.push({ productId: itemId.data, consumableId: null, qty, unitCost });
    } else {
      const consumable = await trx.selectFrom("consumables").select("id").where("id", "=", itemId.data).executeTakeFirst();

      if (!consumable) {
        throw referenceNotFound({ message: "Consumable not found.", field: "lines", index });
      }

      lines.push({ productId: null, consumableId: itemId.data, qty, unitCost });
    }
  }

  return lines;
};
