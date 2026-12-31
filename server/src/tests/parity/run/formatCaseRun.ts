import { formatCaseResult } from "../report/formatCaseResult.ts";
import type { TNotedRun } from "./types.ts";

export const formatCaseRun = ({ parityCase, oldOutcome, result, recordingDifference, orderNotes = [] }: TNotedRun): string => {
  const answer = oldOutcome?.kind === "error" ? `${oldOutcome.statusCode} ${oldOutcome.body.code}` : "ok";
  const oldSideOnly = [`${parityCase.fn}, ${parityCase.name}: no handler, the old side answers ${answer}`, ...orderNotes.map((note) => `  note: ${note}`)];

  return [...(result ? [formatCaseResult(result)] : oldSideOnly), ...(recordingDifference ? [formatCaseResult(recordingDifference)] : [])].join("\n");
};
