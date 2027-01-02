import { pageOf } from "../common.ts";
import { depositListQuerySchema, storedDepositEntrySchema } from "../deposit.ts";
import { queryArgs } from "./args.ts";

export const depositRpc = {
  list_deposits: { args: queryArgs(depositListQuerySchema), result: pageOf(storedDepositEntrySchema) },
};
