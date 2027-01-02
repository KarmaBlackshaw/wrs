import { salesListQuerySchema, salesPageSchema } from "../sale.ts";
import { queryArgs } from "./args.ts";

export const saleRpc = {
  list_sales: { args: queryArgs(salesListQuerySchema), result: salesPageSchema },
};
