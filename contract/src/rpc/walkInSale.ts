import { z } from "zod";
import { storedWalkInSaleQuoteSchema, walkInSaleBodySchema, walkInSaleQuoteBodySchema, walkInSaleSchema } from "../sale.ts";
import { objectBody } from "./args.ts";

export const walkInSaleRpc = {
  quote_walk_in_sale: { args: z.strictObject({ body: objectBody(walkInSaleQuoteBodySchema) }), result: storedWalkInSaleQuoteSchema },
  create_walk_in_sale: { args: z.strictObject({ body: objectBody(walkInSaleBodySchema) }), result: walkInSaleSchema },
};
