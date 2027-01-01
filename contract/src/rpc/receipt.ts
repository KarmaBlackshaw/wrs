import { z } from "zod";
import { idSchema } from "../common.ts";
import {
  receiptCreateSchema,
  receiptFilterSchema,
  receiptListQuerySchema,
  receiptPageSchema,
  receiptReportSchema,
  receiptSchema,
  receiptUpdateSchema,
} from "../receipt.ts";
import { RECEIPT_PHOTO_MIMES } from "../rules/receiptPhotoMimes.ts";
import { lookupIdSchema, queryArgs } from "./args.ts";

export const receiptRpc = {
  list_receipts: { args: queryArgs(receiptListQuerySchema), result: receiptPageSchema },
  get_receipt: { args: z.strictObject({ id: lookupIdSchema }), result: receiptSchema },
  create_receipt: { args: z.strictObject({ body: receiptCreateSchema }), result: receiptSchema },
  update_receipt: {
    args: z.strictObject({ id: lookupIdSchema, body: receiptUpdateSchema.extend({ fileId: z.unknown().optional() }) }),
    result: receiptSchema,
  },
  delete_receipt: { args: z.strictObject({ id: lookupIdSchema }), result: z.object({ fileId: idSchema.nullable() }) },
  get_receipt_report: { args: queryArgs(receiptFilterSchema), result: receiptReportSchema },
  authorize_receipt_scan: {
    args: z.strictObject({ body: z.object({ fileId: z.string().toLowerCase().pipe(idSchema) }) }),
    result: z.object({ fileId: idSchema, mime: z.enum(RECEIPT_PHOTO_MIMES) }),
  },
};
