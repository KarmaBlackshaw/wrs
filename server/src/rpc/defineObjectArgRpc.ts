import { z } from "zod";
import type { TAccess } from "../access/checkAccess.ts";
import type { TCtx } from "../lib/context/makeCtx.ts";
import { DomainError } from "../lib/errors/domainError.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineRpc } from "./defineRpc.ts";

export const defineObjectArgRpc = <A extends z.ZodType, R extends z.ZodType>(
  schemas: { args: A; result: R },
  definition: { objectArg: "body" | "query"; access: TAccess; handle: (ctx: TCtx, args: z.output<A>) => Promise<z.output<R>> }
) =>
  defineRpc(
    { args: z.looseObject({}), result: schemas.result },
    {
      access: definition.access,
      handle: (ctx, raw) => {
        const value = raw[definition.objectArg];
        const isObject = typeof value === "object" && value !== null && !Array.isArray(value);

        if (definition.objectArg in raw && !isObject) {
          throw new DomainError({ statusCode: 400, code: "validation", message: "Some fields are invalid." });
        }

        return definition.handle(ctx, parseArgs(schemas.args, raw));
      },
    }
  );
