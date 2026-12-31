import { meSchema } from "../auth.ts";
import { offlineFunctionsSchema } from "../sync.ts";
import { noArgsSchema } from "./args.ts";

export const identityRpc = {
  get_me: { args: noArgsSchema, result: meSchema },
  get_offline_functions: { args: noArgsSchema, result: offlineFunctionsSchema },
};
