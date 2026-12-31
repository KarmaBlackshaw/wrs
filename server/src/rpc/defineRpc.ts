import type { z } from "zod";
import { checkAccess, type TAccess } from "../access/checkAccess.ts";
import { makeCtx, type TCtx, type TRpcCall } from "../lib/context/makeCtx.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";

export type TRpcEntry = { access: TAccess; run: (call: TRpcCall) => Promise<unknown> };

export const defineRpc = <A extends z.ZodType, R extends z.ZodType>(
  schemas: { args: A; result: R },
  definition: { access: TAccess; handle: (ctx: TCtx, args: z.output<A>) => Promise<z.output<R>> | z.output<R> }
): TRpcEntry => ({
  access: definition.access,
  run: async ({ rawArgs, ...call }) => {
    const ctx = await makeCtx(call);
    checkAccess(definition.access, ctx);
    const args = parseArgs(schemas.args, rawArgs);
    const result = await definition.handle(ctx, args);

    return result;
  },
});
