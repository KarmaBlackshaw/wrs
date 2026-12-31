import type { z } from "zod";
import type { TCompareSides, TOutcome } from "../types.ts";

type TAcceptReportedField = Pick<TCompareSides, "args" | "argsSchema"> & { oracle: TOutcome; node: TOutcome };
type TAcceptedOutcome = { outcome: TOutcome; notes: string[] };

const toField = ({ path }: z.core.$ZodIssue, hasArgumentName: boolean) => (hasArgumentName || path.length === 1 ? path : path.slice(1)).join(".");

export const acceptReportedField = ({ oracle, node, args, argsSchema }: TAcceptReportedField): TAcceptedOutcome => {
  const unchanged = { outcome: node, notes: [] };

  if (!argsSchema || oracle.kind === "ok" || node.kind === "ok" || oracle.body.code !== "validation" || node.body.code !== "validation") {
    return unchanged;
  }

  const oracleField = oracle.body.details?.field;
  const nodeField = node.body.details?.field;

  if (typeof oracleField !== "string" || typeof nodeField !== "string" || nodeField === "" || nodeField === oracleField) {
    return unchanged;
  }

  const hasArgumentName = Object.keys(args).some((name) => oracleField.startsWith(`${name}.`));
  const { error } = argsSchema.safeParse(args);
  const isReported = error?.issues.some((issue) => toField(issue, hasArgumentName) === nodeField) ?? false;

  if (!isReported) {
    return unchanged;
  }

  return {
    outcome: { ...node, body: { ...node.body, details: { ...node.body.details, field: oracleField } } },
    notes: [`outcome.details.field: oracle "${oracleField}", node "${nodeField}" (the args schema reports it too)`],
  };
};
