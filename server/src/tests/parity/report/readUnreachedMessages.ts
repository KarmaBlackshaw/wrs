import type { TFunctionEvidence } from "../types.ts";
import { readProducedErrors } from "./readProducedErrors.ts";

export const readUnreachedMessages = (evidence: Pick<TFunctionEvidence, "fn" | "runs" | "raiseSites">) => {
  const toText = ({ code, message }: { code: string; message?: string }) => `${code} ${JSON.stringify(message)}`;
  const produced = new Set(readProducedErrors(evidence).map(toText));

  return [...new Set(evidence.raiseSites.map(toText))].filter((text) => !produced.has(text));
};
