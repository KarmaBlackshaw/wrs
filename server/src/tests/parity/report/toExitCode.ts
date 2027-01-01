import type { TParityReport } from "../types.ts";

export const toExitCode = ({ report, handledFunctions }: { report: TParityReport; handledFunctions: ReadonlySet<string> }): 0 | 1 => {
  const { functions, drift, exemptions, exclusions, ignoredKeys, recordingDifferences } = report;
  const ported = new Set(functions.filter(({ status }) => status === "ported").map(({ fn }) => fn));

  const isClean =
    drift.length === 0 &&
    recordingDifferences.length === 0 &&
    [...exemptions, ...exclusions, ...ignoredKeys].every(({ problem }) => problem == null) &&
    functions.every(({ status, failures }) => status !== "failed" && failures.every(({ verdict }) => verdict !== "unhandled")) &&
    [...handledFunctions].every((fn) => ported.has(fn));

  return isClean ? 0 : 1;
};
