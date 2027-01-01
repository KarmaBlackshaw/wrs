import { z } from "zod";
import {
  customerPriceRemovedSchema,
  customerPriceRemoveSchema,
  customerPriceSchema,
  customerPriceSetSchema,
  customerPricingSchema,
  customerTypeResultSchema,
  customerTypeSetSchema,
  priceTierRemovedSchema,
  priceTierRemoveSchema,
  priceTierSchema,
  priceTierSetSchema,
} from "../pricing.ts";
import { lookupIdSchema } from "./args.ts";

export const pricingRpc = {
  list_price_tiers: { args: z.strictObject({ product_id: lookupIdSchema }), result: z.array(priceTierSchema) },
  set_price_tier: { args: z.strictObject({ product_id: lookupIdSchema, body: priceTierSetSchema }), result: priceTierSchema },
  remove_price_tier: { args: z.strictObject({ product_id: lookupIdSchema, body: priceTierRemoveSchema }), result: priceTierRemovedSchema },
  get_customer_pricing: { args: z.strictObject({ customer_id: lookupIdSchema }), result: customerPricingSchema },
  set_customer_price: { args: z.strictObject({ customer_id: lookupIdSchema, body: customerPriceSetSchema }), result: customerPriceSchema },
  remove_customer_price: {
    args: z.strictObject({ customer_id: lookupIdSchema, body: customerPriceRemoveSchema }),
    result: customerPriceRemovedSchema,
  },
  set_customer_type: { args: z.strictObject({ customer_id: lookupIdSchema, body: customerTypeSetSchema }), result: customerTypeResultSchema },
};
