import type { TParityReport, TReportInput } from "../types.ts";
import { buildFunctionReport } from "./buildFunctionReport.ts";
import { checkExclusions } from "./checkExclusions.ts";
import { checkExemptions } from "./checkExemptions.ts";

export const buildReport = (input: TReportInput): TParityReport => {
  const exemptions = checkExemptions(input);
  const exclusions = checkExclusions(input);

  return {
    functions: input.functions.map((evidence) => buildFunctionReport({ evidence, exemptions, exclusions })),
    drift: input.drift,
    exemptions,
    exclusions,
    recordingDifferences: input.functions.flatMap(({ runs }) => runs.flatMap(({ recordingDifference }) => recordingDifference ?? [])),
    seconds: input.seconds,
  };
};
