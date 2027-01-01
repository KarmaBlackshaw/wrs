import { z } from "zod";

const rowChange = z.object({ table: z.string(), before: z.string().nullable(), after: z.string().nullable() });

const rawError = z.object({
  sqlstate: z.string(),
  message: z.string(),
  detail: z.string().optional(),
  constraint: z.string().optional(),
});

export const recorderNotice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("state"), hash: z.string(), changes: z.array(rowChange) }),
  z.object({
    kind: z.literal("start"),
    fn: z.string(),
    args: z.record(z.string(), z.json()),
    claims: z.object({ sub: z.string().optional() }),
    headers: z.object({ "x-workspace": z.string().optional() }),
    now: z.string(),
    transactionTime: z.string(),
    mode: z.string(),
    sequences: z.record(z.string(), z.number().nullable()),
    triggerCount: z.number(),
    hasOrphanLogin: z.boolean(),
    depth: z.number(),
    stateHash: z.string(),
  }),
  z.object({
    kind: z.literal("end"),
    outcome: z.discriminatedUnion("kind", [z.object({ kind: z.literal("ok"), result: z.json() }), z.object({ kind: z.literal("error"), error: rawError })]),
    changes: z.array(rowChange),
  }),
]);
