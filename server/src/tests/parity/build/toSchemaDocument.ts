import { z } from "zod";

export const toSchemaDocument = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input", unrepresentable: "any" });
