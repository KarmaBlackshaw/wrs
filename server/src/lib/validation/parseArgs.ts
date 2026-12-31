import type { z } from "zod";
import { DomainError } from "../errors/domainError.ts";

export const parseArgs = <S extends z.ZodType>(schema: S, raw: unknown): z.output<S> => {
  const parsed = schema.safeParse(raw);

  if (parsed.success) {
    return parsed.data;
  }

  const [root, ...path] = parsed.error.issues[0]?.path ?? [];

  if (root === "body" || root === "query") {
    throw new DomainError({ statusCode: 400, code: "validation", message: "Some fields are invalid.", details: { field: path.join(".") || root } });
  }

  throw new DomainError({ statusCode: 400, code: "validation", message: "The request is invalid." });
};
