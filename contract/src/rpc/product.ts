import { z } from "zod";
import {
  priceCreateSchema,
  priceSchema,
  productCreateSchema,
  productListQuerySchema,
  productUpdateSchema,
  productVariationCreateSchema,
  storedProductSchema,
} from "../product.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const productRpc = {
  list_products: { args: queryArgs(productListQuerySchema), result: z.array(storedProductSchema) },
  list_product_prices: { args: z.strictObject({ product_id: lookupIdSchema }), result: z.array(priceSchema) },
  create_product: { args: z.strictObject({ body: productCreateSchema }), result: storedProductSchema },
  create_variation: { args: z.strictObject({ product_id: lookupIdSchema, body: productVariationCreateSchema }), result: storedProductSchema },
  update_product: { args: z.strictObject({ id: lookupIdSchema, body: productUpdateSchema }), result: storedProductSchema },
  create_price: { args: z.strictObject({ product_id: lookupIdSchema, body: priceCreateSchema }), result: priceSchema },
};
