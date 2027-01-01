import { buildReport } from "../../../../parity/report/buildReport.ts";
import type { TFunctionEvidence, TReportInput } from "../../../../parity/types.ts";
import { portedEvidence } from "./portedEvidence.ts";

export const toReport = ({ evidence, ...input }: { evidence?: Partial<TFunctionEvidence> } & Partial<TReportInput> = {}) =>
  buildReport({
    functions: [{ ...portedEvidence, ...evidence }],
    drift: [],
    exemptions: [],
    exclusions: [],
    ignoredKeys: [],
    hasProofFile: () => true,
    isFullRun: true,
    seconds: 1.25,
    ...input,
  });
