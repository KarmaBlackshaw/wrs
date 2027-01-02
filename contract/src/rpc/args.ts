import { z } from "zod";
import { idSchema } from "../common.ts";

export const noArgsSchema = z.strictObject({});

export const lookupIdSchema = idSchema.nullable();

const readQuery = <T extends z.ZodType>(raw: z.input<T> | null | undefined): unknown => {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const filled = Object.entries(raw).filter(([, value]) => value != null && value !== "");

  return Object.fromEntries(filled.map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]));
};

export const objectBody = <T extends z.ZodType>(schema: T) =>
  z.preprocess((body: z.input<T>): unknown => (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}), schema);

export const wholeList = <T extends z.ZodArray>(schema: T) =>
  z.preprocess((list: z.input<T>): unknown => (schema.safeParse(list).success ? list : undefined), schema);

export const queryArgs = <T extends z.ZodType>(schema: T) => z.strictObject({ query: z.preprocess(readQuery<T>, schema).prefault(null) });
