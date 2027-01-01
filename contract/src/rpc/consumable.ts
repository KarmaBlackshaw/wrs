import { z } from "zod";
import { consumableCreateSchema, consumableSchema, consumableUpdateSchema, usagesPutBodySchema } from "../consumable.ts";
import { lookupIdSchema, noArgsSchema } from "./args.ts";

const readUsagesBody = (body: z.input<typeof usagesPutBodySchema>): unknown => (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {});

export const consumableRpc = {
  list_consumables: { args: noArgsSchema, result: z.array(consumableSchema) },
  create_consumable: { args: z.strictObject({ body: consumableCreateSchema }), result: consumableSchema },
  update_consumable: { args: z.strictObject({ id: lookupIdSchema, body: consumableUpdateSchema }), result: consumableSchema },
  put_consumable_usages: {
    args: z.strictObject({ id: lookupIdSchema, body: z.preprocess(readUsagesBody, usagesPutBodySchema) }),
    result: consumableSchema,
  },
};
