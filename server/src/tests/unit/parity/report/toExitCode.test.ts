import { describe, expect, it } from "vitest";
import { toExitCode } from "../../../parity/report/toExitCode.ts";
import type { TCaseRun, TParityReport } from "../../../parity/types.ts";
import { portedEvidence } from "./support/portedEvidence.ts";
import { toReport } from "./support/toReport.ts";
import { toRun } from "./support/toRun.ts";

const NONE = new Set<string>();
const HANDLED = new Set(["pay"]);

const oldSideRuns = portedEvidence.runs.map(({ parityCase, oldOutcome }): TCaseRun => ({ parityCase, oldOutcome }));
const unported = { hasHandler: false, runs: oldSideRuns };
const caseResult = toRun({ name: "bad", verdict: "failed" }).result;

const dirtyReports: { name: string; report: TParityReport }[] = [
  { name: "drift", report: toReport({ evidence: unported, drift: [{ object: "function app.x", change: "new", functions: [] }] }) },
  { name: "a recording difference", report: { ...toReport({ evidence: unported }), recordingDifferences: caseResult ? [caseResult] : [] } },
  {
    name: "an invalid exemption",
    report: toReport({ evidence: unported, exemptions: [{ fn: "gone", code: "conflict", proof: "a", reason: "b", closureHash: "c" }] }),
  },
  {
    name: "an invalid exclusion",
    report: toReport({ evidence: unported, exclusions: [{ fn: "gone", caseName: "a", reasonKind: "own_trigger", reason: "b" }] }),
  },
  {
    name: "an invalid ignored key",
    report: toReport({ evidence: unported, ignoredKeys: [{ fn: "gone", path: "body.extra", reason: "a", closureHash: "b" }] }),
  },
  {
    name: "an unhandled case without a handler",
    report: toReport({ evidence: { ...unported, runs: [...oldSideRuns, toRun({ name: "bad", verdict: "unhandled" })] } }),
  },
  { name: "a failed function", report: toReport({ evidence: { runs: [...portedEvidence.runs, toRun({ name: "bad", verdict: "failed" })] } }) },
];

describe("toExitCode", () => {
  it("is 0 with no handlers and all clean", () => {
    expect(toExitCode({ report: toReport({ evidence: unported }), handledFunctions: NONE })).toBe(0);
  });

  it("is 0 for a run of one ported function", () => {
    expect(toExitCode({ report: toReport({ isFullRun: false }), handledFunctions: HANDLED })).toBe(0);
  });

  it("is 1 for a handled function that misses the bar with every case passing", () => {
    const report = toReport({ evidence: { schema: undefined } });
    expect(report.functions[0]?.failures).toEqual([]);
    expect(toExitCode({ report, handledFunctions: HANDLED })).toBe(1);
  });

  it("is 1 for a handled function the report does not hold", () => {
    expect(toExitCode({ report: toReport(), handledFunctions: new Set(["pay", "gone"]) })).toBe(1);
  });

  it.each(dirtyReports)("is 1 with $name", ({ report }) => {
    expect(toExitCode({ report, handledFunctions: NONE })).toBe(1);
  });
});
