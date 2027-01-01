import type { TParityReport } from "../types.ts";
import { formatCaseCounts } from "./formatCaseCounts.ts";
import { formatFailure } from "./formatFailure.ts";
import { formatSection } from "./formatSection.ts";
import { takeFirst } from "./takeFirst.ts";

const toProblemText = (problem: string | undefined) => (problem == null ? "" : ` INVALID: ${problem}`);

export const formatReport = (report: TParityReport): string => {
  const { functions, drift, exemptions, exclusions, ignoredKeys, recordingDifferences, seconds } = report;
  const portedCount = functions.filter(({ status }) => status === "ported").length;

  const functionLines = functions.flatMap(({ fn, status, hasHandler, reasons, counts, notes }) => [
    reasons.length === 0 ? `${fn}: ${status}` : `${fn}: ${status}: ${reasons.join("; ")}`,
    ...(hasHandler ? [`  cases: ${formatCaseCounts(counts)}`] : []),
    ...takeFirst({ lines: notes.map((note) => `  note: ${note}`), noun: "notes" }),
  ]);

  const failureLines = functions.flatMap(({ failures }) => takeFirst({ lines: failures.map(formatFailure), noun: "failures" }));

  const failureCount = functions.reduce((total, { failures }) => total + failures.length, 0);
  const driftLines = drift.map(({ object, change, functions: reached }) => `  ${object}: ${change}, reached by ${reached.join(", ") || "no api function"}`);

  const exemptionLines = exemptions.map(({ fn, code, proof, reason, problem }) => `  ${fn} ${code} (${proof}): ${reason}${toProblemText(problem)}`);

  const exclusionLines = exclusions.map(
    ({ fn, caseName, reason, coveredBy, problem }) =>
      `  ${fn}, ${caseName}: ${reason}, ${coveredBy ? `covered by ${coveredBy}` : "not covered"}${toProblemText(problem)}`
  );

  const ignoredKeyLines = ignoredKeys.map(({ fn, path, when, reason, problem }) => {
    const condition = when ? ` when ${when.path} is ${JSON.stringify(when.value)}` : "";

    return `  ${fn} ${path}${condition}: ${reason}${toProblemText(problem)}`;
  });

  return [
    `${portedCount} of ${functions.length} ported`,
    ...functionLines,
    formatSection({ title: "Failures", lines: failureLines, count: failureCount }),
    formatSection({ title: "Drift", lines: driftLines }),
    formatSection({ title: "Recording differences", lines: recordingDifferences.map(formatFailure) }),
    formatSection({ title: "Exemptions", lines: exemptionLines }),
    formatSection({ title: "Exclusions", lines: exclusionLines }),
    formatSection({ title: "Ignored keys", lines: ignoredKeyLines }),
    `${seconds.toFixed(1)} s`,
  ].join("\n");
};
