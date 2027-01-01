import type { TCaseResult, TCaseSource, TFunctionEvidence, TFunctionReport, TParityReport } from "../types.ts";
import { countDistinctCalls } from "./countDistinctCalls.ts";
import { formatCount } from "./formatCount.ts";
import { formatDifference } from "./formatDifference.ts";
import { isCountedRun } from "./isCountedRun.ts";
import { readProducedCodes } from "./readProducedCodes.ts";
import { readSchemaProblems } from "./readSchemaProblems.ts";
import { readUndecidedPermissions } from "./readUndecidedPermissions.ts";
import { readUnreachedMessages } from "./readUnreachedMessages.ts";
import { toCaseResult } from "./toCaseResult.ts";

type TFunctionReportInput = { evidence: TFunctionEvidence } & Pick<TParityReport, "exemptions" | "exclusions" | "ignoredKeys">;

const MIN_CASES = 5;

const countVerdicts = (results: readonly TCaseResult[]) => ({
  passed: results.filter(({ verdict }) => verdict === "passed").length,
  failed: results.filter(({ verdict }) => verdict === "failed").length,
  unhandled: results.filter(({ verdict }) => verdict === "unhandled").length,
});

export const buildFunctionReport = ({ evidence, exemptions, exclusions, ignoredKeys }: TFunctionReportInput): TFunctionReport => {
  const { fn, hasHandler, schema, hasArguments, hasBaseCase, runs, races, requiredCodes, isLocking } = evidence;
  const { unreadableSites, unreadablePermissions } = evidence;
  const results = runs.map((run) => toCaseResult({ run, hasHandler })).filter((result) => result != null);
  const ofSource = (source: TCaseSource) => results.filter(({ parityCase }) => parityCase.source === source);
  const failures = results.filter(({ verdict }) => verdict !== "passed");
  const { failed, unhandled } = countVerdicts(results);

  const countedRuns = runs.filter(isCountedRun);
  const countedCalls = countDistinctCalls(countedRuns);
  const oldSideRuns = runs.filter(({ oldOutcome }) => oldOutcome != null);
  const accessRuns = runs.filter(({ parityCase }) => parityCase.source === "access");
  const accessFailures = failures.filter(({ parityCase }) => parityCase.source === "access");

  const producedCodes = readProducedCodes(evidence);
  const exemptedCodes = exemptions.filter((exemption) => exemption.fn === fn && exemption.problem == null).map(({ code }) => code);
  const missingCodes = requiredCodes.filter((code) => !producedCodes.has(code) && !exemptedCodes.includes(code));

  const uncovered = exclusions.filter((exclusion) => exclusion.fn === fn && (!exclusion.coveredBy || exclusion.problem != null));
  const unreachedMessages = hasHandler ? readUnreachedMessages(evidence) : [];
  const undecidedPermissions = hasHandler ? readUndecidedPermissions(evidence) : [];

  const validIgnoredKeys = ignoredKeys.filter((entry) => entry.fn === fn && entry.problem == null);
  const schemaProblems = schema ? readSchemaProblems({ schema, hasArguments, runs, ignoredKeys: validIgnoredKeys }) : [];

  const checks = [
    { isMet: hasHandler, reason: `no handler (${formatCount(oldSideRuns.length, "case")} ran on the old side)` },
    { isMet: schema != null, reason: "no schema" },
    ...schemaProblems.map((reason) => ({ isMet: false, reason })),
    { isMet: hasBaseCase, reason: "no base case" },
    { isMet: failed === 0, reason: `${formatCount(failed, "case")} failed` },
    { isMet: unhandled === 0, reason: `${formatCount(unhandled, "case")} unhandled` },
    { isMet: countedCalls >= MIN_CASES, reason: `${countedCalls} of at least ${MIN_CASES} different recorded or written calls` },
    { isMet: countedRuns.some(({ oldOutcome }) => oldOutcome?.kind === "ok"), reason: "no recorded or written case succeeds" },
    { isMet: missingCodes.length === 0, reason: `no case produces ${missingCodes.join(", ")}` },
    ...unreadableSites.map((site) => ({ isMet: false, reason: `unreadable error site: ${site}` })),
    ...unreadablePermissions.filter(({ isCallerCheck }) => isCallerCheck).map(({ site }) => ({ isMet: false, reason: `unreadable permission check: ${site}` })),
    { isMet: accessFailures.length === 0, reason: `${formatCount(accessFailures.length, "access case")} did not pass` },
    { isMet: !hasBaseCase || accessRuns.length > 0, reason: "no access case ran" },
    { isMet: !isLocking || races.some(({ hasWaited }) => hasWaited), reason: "no race in which the old function waits" },
    ...races.map(({ name, differences: [first] }) => ({
      isMet: first == null,
      reason: `race ${name} differs: ${first ? formatDifference(first) : ""}`,
    })),
    {
      isMet: uncovered.length === 0,
      reason: `${formatCount(uncovered.length, "excluded call")} without a valid coveredBy: ${uncovered.map(({ caseName }) => caseName).join(", ")}`,
    },
  ];

  const reasons = checks.filter(({ isMet }) => !isMet).map(({ reason }) => reason);
  const incompleteStatus = hasHandler && failures.length > 0 ? "failed" : "not ported";

  return {
    fn,
    hasHandler,
    status: reasons.length === 0 ? "ported" : incompleteStatus,
    reasons,
    counts: {
      recorded: countVerdicts(ofSource("recorded")),
      written: countVerdicts(ofSource("written")),
      access: countVerdicts(ofSource("access")),
      clock: countVerdicts(ofSource("clock")),
      generated: countVerdicts(ofSource("generated")),
    },
    missingCodes,
    failures,
    notes: [
      ...(unreachedMessages.length > 0 ? [`no case reached: ${unreachedMessages.join("; ")}`] : []),
      ...(undecidedPermissions.length > 0 ? [`no case shows what these permissions decide: ${undecidedPermissions.join(", ")}`] : []),
      ...unreadablePermissions.filter(({ isCallerCheck }) => !isCallerCheck).map(({ site }) => `permission check with a code from a variable: ${site}`),
      ...results.flatMap(({ parityCase, notes }) => notes.map((note) => `${parityCase.name}: ${note}`)),
    ],
  };
};
