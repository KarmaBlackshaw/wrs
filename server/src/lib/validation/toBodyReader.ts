import { z } from "zod";
import { parseArgs } from "./parseArgs.ts";

export type TReadBody = <T>(schema: z.ZodType<T>) => T;

export const toBodyReader =
  (raw: unknown): TReadBody =>
  (schema) =>
    parseArgs(z.looseObject({ body: schema }), raw).body;
