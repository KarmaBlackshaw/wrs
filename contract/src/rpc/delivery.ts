import { pageOf } from "../common.ts";
import { deliveryListQuerySchema, deliverySchema } from "../trip.ts";
import { queryArgs } from "./args.ts";

export const deliveryRpc = {
  list_deliveries: { args: queryArgs(deliveryListQuerySchema), result: pageOf(deliverySchema) },
};
