import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { z } from "zod";
import type { TAccess } from "../access/checkAccess.ts";
import type { TCtx } from "../lib/context/makeCtx.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineRpc } from "./defineRpc.ts";

export const defineLateBodyRpc = <B, R extends z.ZodType>(
  schemas: { args: z.ZodType<{ id: string | null; body: B }>; result: R },
  definition: { access: TAccess; handle: (ctx: TCtx, args: { id: string | null; readBody: () => B }) => Promise<z.output<R>> }
) =>
  defineRpc(
    { args: z.looseObject({ id: lookupIdSchema }), result: schemas.result },
    {
      access: definition.access,
      handle: (ctx, raw) => definition.handle(ctx, { id: raw.id, readBody: () => parseArgs(schemas.args, raw).body }),
    }
  );
