import { z } from "zod";
import { shortageBodySchema, shortageSchema } from "../shortage.ts";

export const shortageRpc = {
  create_shortage: { args: z.strictObject({ body: shortageBodySchema }), result: shortageSchema },
};
