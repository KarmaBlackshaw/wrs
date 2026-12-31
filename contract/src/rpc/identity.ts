import { z } from "zod";
import { meSchema } from "../auth.ts";
import { offlineFunctionsSchema } from "../sync.ts";

const noArgsSchema = z.strictObject({});

export const identityRpc = {
  get_me: { args: noArgsSchema, result: meSchema },
  get_offline_functions: { args: noArgsSchema, result: offlineFunctionsSchema },
};
