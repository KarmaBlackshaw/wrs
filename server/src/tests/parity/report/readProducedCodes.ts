import type { TFunctionEvidence } from "../types.ts";
import { readProducedErrors } from "./readProducedErrors.ts";

export const readProducedCodes = (evidence: Pick<TFunctionEvidence, "fn" | "runs">) => new Set<string>(readProducedErrors(evidence).map(({ code }) => code));
