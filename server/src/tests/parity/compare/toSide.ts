import type { TJson, TOutcome, TRowDiff } from "../types.ts";
import type { TSide } from "./types.ts";

export const toSide = (outcome: TOutcome, rows: TRowDiff[]): TSide => {
  if (outcome.kind === "ok") {
    return { kind: "ok", response: outcome.result, rows };
  }

  const { statusCode, body } = outcome;
  const response: TJson = JSON.parse(JSON.stringify({ statusCode, ...body, details: body.details ?? null }));

  return { kind: "error", response, rows };
};
