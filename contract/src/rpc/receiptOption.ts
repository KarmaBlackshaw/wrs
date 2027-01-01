import { z } from "zod";
import { idSchema } from "../common.ts";
import {
  receiptBusinessSchema,
  receiptCategoryCreateSchema,
  receiptNameSchema,
  receiptOptionsSchema,
  receiptSubcategorySchema,
  receiptTagNameSchema,
  receiptTagSchema,
} from "../receipt.ts";
import { lookupIdSchema, noArgsSchema } from "./args.ts";

const savedCategorySchema = receiptSubcategorySchema.extend({
  parentId: idSchema.nullable(),
});

export const receiptOptionRpc = {
  list_receipt_options: { args: noArgsSchema, result: receiptOptionsSchema },
  create_receipt_business: {
    args: z.strictObject({ body: receiptNameSchema }),
    result: receiptBusinessSchema,
  },
  update_receipt_business: {
    args: z.strictObject({ id: lookupIdSchema, body: receiptNameSchema }),
    result: receiptBusinessSchema,
  },
  delete_receipt_business: {
    args: z.strictObject({ id: lookupIdSchema }),
    result: z.null(),
  },
  create_receipt_category: {
    args: z.strictObject({
      body: receiptCategoryCreateSchema.extend({
        parentId: lookupIdSchema.optional(),
      }),
    }),
    result: savedCategorySchema,
  },
  update_receipt_category: {
    args: z.strictObject({ id: lookupIdSchema, body: receiptNameSchema }),
    result: savedCategorySchema,
  },
  delete_receipt_category: {
    args: z.strictObject({ id: lookupIdSchema }),
    result: z.null(),
  },
  create_receipt_tag: {
    args: z.strictObject({ body: receiptTagNameSchema }),
    result: receiptTagSchema,
  },
  update_receipt_tag: {
    args: z.strictObject({ id: lookupIdSchema, body: receiptTagNameSchema }),
    result: receiptTagSchema,
  },
  delete_receipt_tag: {
    args: z.strictObject({ id: lookupIdSchema }),
    result: z.null(),
  },
};
