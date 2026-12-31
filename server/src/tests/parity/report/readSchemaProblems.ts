import type { z } from "zod";
import { findUndeclaredKeys } from "../build/findUndeclaredKeys.ts";
import type { TCaseRun } from "../types.ts";
import { formatCount } from "./formatCount.ts";
import { isCountedRun } from "./isCountedRun.ts";

type TSchemaProblemsOptions = { schema: z.ZodType; hasArguments: boolean; runs: readonly TCaseRun[] };

export const readSchemaProblems = ({ schema, hasArguments, runs }: TSchemaProblemsOptions): string[] => {
  const accepted = runs.filter((run) => isCountedRun(run) && run.oldOutcome?.kind === "ok").map(({ parityCase }) => parityCase);

  const refused = accepted.flatMap(({ name, args }) => {
    const { error } = schema.safeParse(args);
    const [issue] = error?.issues ?? [];

    return issue ? [`${name}: ${issue.path.join(".") || "args"}: ${issue.message}`] : [];
  });

  const undeclaredKeys = [...new Set(accepted.flatMap(({ args }) => findUndeclaredKeys({ schema, args })))];
  const hasGenerated = runs.some(({ parityCase }) => parityCase.source === "generated");

  return [
    ...(refused.length > 0 ? [`args refuses ${formatCount(refused.length, "call")} the old function accepts, the first is ${refused[0]}`] : []),
    ...(undeclaredKeys.length > 0 ? [`args does not declare ${undeclaredKeys.join(", ")}`] : []),
    ...(hasArguments && !hasGenerated ? ["no case came out of args"] : []),
  ];
};
