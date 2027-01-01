import { z } from "zod";
import { pageOf } from "../common.ts";
import { supplierCreateSchema, supplierListQuerySchema, supplierOptionSchema, supplierSchema, supplierUpdateSchema } from "../supplier.ts";
import { lookupIdSchema, noArgsSchema, queryArgs } from "./args.ts";

export const supplierRpc = {
  list_suppliers: { args: queryArgs(supplierListQuerySchema), result: pageOf(supplierSchema) },
  list_supplier_options: { args: noArgsSchema, result: z.array(supplierOptionSchema) },
  create_supplier: { args: z.strictObject({ body: supplierCreateSchema }), result: supplierSchema },
  update_supplier: { args: z.strictObject({ id: lookupIdSchema, body: supplierUpdateSchema }), result: supplierSchema },
};
