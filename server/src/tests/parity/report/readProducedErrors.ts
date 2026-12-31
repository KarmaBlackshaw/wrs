import { z } from "zod";
import type { TFunctionEvidence } from "../types.ts";

type TProducedError = { code: string; message?: string };

const PUSH_FUNCTION = "push_ops";

const pushResultSchema = z.object({
  results: z.array(z.object({ codes: z.array(z.string()).optional(), message: z.string().optional() })),
});

export const readProducedErrors = ({ fn, runs }: Pick<TFunctionEvidence, "fn" | "runs">): TProducedError[] =>
  runs.flatMap(({ oldOutcome }) => {
    if (!oldOutcome) {
      return [];
    }

    if (oldOutcome.kind === "error") {
      return [oldOutcome.body];
    }

    const { data } = pushResultSchema.safeParse(oldOutcome.result);

    return fn === PUSH_FUNCTION && data ? data.results.flatMap(({ codes = [], message }) => codes.map((code) => ({ code, message }))) : [];
  });
