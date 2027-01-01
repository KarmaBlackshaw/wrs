import { z } from "zod";
import { fileCreateBodySchema, fileSchema } from "../file.ts";

export const fileRpc = {
  create_file: { args: z.strictObject({ body: fileCreateBodySchema }), result: fileSchema },
};
