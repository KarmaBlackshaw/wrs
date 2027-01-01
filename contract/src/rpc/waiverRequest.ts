import { z } from "zod";
import { waiverRequestCreateSchema, waiverRequestRejectBodySchema, waiverRequestSchema } from "../customer.ts";
import { lookupIdSchema } from "./args.ts";

export const waiverRequestRpc = {
  create_waiver_request: { args: z.strictObject({ body: waiverRequestCreateSchema }), result: waiverRequestSchema },
  approve_waiver_request: { args: z.strictObject({ id: lookupIdSchema }), result: waiverRequestSchema },
  reject_waiver_request: { args: z.strictObject({ id: lookupIdSchema, body: waiverRequestRejectBodySchema }), result: waiverRequestSchema },
};
