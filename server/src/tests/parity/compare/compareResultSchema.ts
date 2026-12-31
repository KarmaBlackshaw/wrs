import type { z } from "zod";
import { RESULT_SCHEMA_PATH } from "../constants/parity.ts";
import type { TCompareSides, TDifference, TOutcome } from "../types.ts";
import type { TFindings } from "./types.ts";

type TResultSchemaOptions = Pick<TCompareSides, "resultSchema" | "isDerivedCase"> & { oracle: TOutcome; node: TOutcome };

const MAX_ISSUES = 3;

const toKey = ({ path, code }: z.core.$ZodIssue) => JSON.stringify([path, code]);

const describeIssues = (issues: readonly z.core.$ZodIssue[]) => {
  const lines = issues.slice(0, MAX_ISSUES).map(({ path, message }) => `${path.join(".") || "result"}: ${message}`);

  return [...lines, ...(issues.length > MAX_ISSUES ? [`${issues.length - MAX_ISSUES} more`] : [])].join("; ");
};

const describeOld = ({ oracle, hasOldIssues }: { oracle: TOutcome; hasOldIssues: boolean }) => {
  if (oracle.kind === "error") {
    return "an error, which has no result";
  }

  return hasOldIssues ? "a result without these problems, but with others" : "a result that fits the schema";
};

export const compareResultSchema = ({ oracle, node, resultSchema, isDerivedCase = false }: TResultSchemaOptions): TFindings => {
  if (!resultSchema || node.kind === "error") {
    return { differences: [], notes: [] };
  }

  const nodeIssues = resultSchema.safeParse(node.result).error?.issues ?? [];
  const oldIssues = oracle.kind === "ok" ? (resultSchema.safeParse(oracle.result).error?.issues ?? []) : [];
  const oldKeys = new Set(oldIssues.map(toKey));
  const shared = nodeIssues.filter((issue) => oldKeys.has(toKey(issue)));
  const nodeOnly = nodeIssues.filter((issue) => !oldKeys.has(toKey(issue)));
  const differences: TDifference[] = [];

  if (nodeOnly.length > 0) {
    differences.push({ path: RESULT_SCHEMA_PATH, oracle: describeOld({ oracle, hasOldIssues: oldIssues.length > 0 }), node: describeIssues(nodeOnly) });
  }

  if (shared.length > 0 && !isDerivedCase) {
    differences.push({
      path: RESULT_SCHEMA_PATH,
      oracle: "a result that does not fit either: correct the schema in the contract",
      node: describeIssues(shared),
    });
  }

  return {
    differences,
    notes: shared.length > 0 && isDerivedCase ? [`${RESULT_SCHEMA_PATH}: the old result does not fit either: ${describeIssues(shared)}`] : [],
  };
};
