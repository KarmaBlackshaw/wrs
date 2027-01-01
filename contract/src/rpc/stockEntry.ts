import { z } from "zod";
import { pageOf } from "../common.ts";
import { stockEntryBodySchema, stockEntryListQuerySchema, stockEntrySchema } from "../consumable.ts";
import { queryArgs } from "./args.ts";

export const stockEntryRpc = {
  list_stock_entries: { args: queryArgs(stockEntryListQuerySchema), result: pageOf(stockEntrySchema) },
  create_stock_entry: { args: z.strictObject({ body: stockEntryBodySchema }), result: stockEntrySchema },
};
