import { z } from "zod";
import { waiverRequestRejectBodySchema } from "../customer.ts";
import { voidBodySchema, voidSchema } from "../void.ts";
import { lookupIdSchema } from "./args.ts";

export const voidRpc = {
  create_void: { args: z.strictObject({ body: voidBodySchema }), result: voidSchema },
  approve_void: { args: z.strictObject({ id: lookupIdSchema }), result: voidSchema },
  reject_void: { args: z.strictObject({ id: lookupIdSchema, body: waiverRequestRejectBodySchema }), result: voidSchema },
};
