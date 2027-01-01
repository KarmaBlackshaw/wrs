import { z } from "zod";
import { attachmentCreateBodySchema, attachmentListSchema, attachmentSchema, attachmentTargetSchema } from "../attachment.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const attachmentRpc = {
  list_attachments: { args: queryArgs(attachmentTargetSchema), result: attachmentListSchema },
  create_attachment: { args: z.strictObject({ body: attachmentCreateBodySchema }), result: attachmentSchema },
  delete_attachment: { args: z.strictObject({ id: lookupIdSchema }), result: attachmentSchema },
};
