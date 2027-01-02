import { meSummarySchema } from "../me.ts";
import { noArgsSchema } from "./args.ts";

export const meRpc = {
  get_me_summary: { args: noArgsSchema, result: meSummarySchema },
};
