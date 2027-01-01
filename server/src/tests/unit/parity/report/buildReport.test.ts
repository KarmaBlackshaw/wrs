import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toExclusionGrounds } from "../../../parity/build/toExclusionGrounds.ts";
import { toExitCode } from "../../../parity/report/toExitCode.ts";
import type { TCaseRun, TExclusion, TExemption, TFunctionEvidence, TJsonObject, TRecording } from "../../../parity/types.ts";
import { portedEvidence } from "./support/portedEvidence.ts";
import { toError } from "./support/toError.ts";
import { toReport } from "./support/toReport.ts";
import { toRun } from "./support/toRun.ts";

const { runs } = portedEvidence;
const accessRuns = runs.filter(({ parityCase }) => parityCase.source === "access");
const countedRuns = runs.filter(({ parityCase }) => parityCase.source !== "access");
const withoutResult = ({ parityCase, oldOutcome }: TCaseRun): TCaseRun => ({ parityCase, oldOutcome });
const difference = { path: "result", oracle: "1", node: "2" };

const withArgs = (run: TCaseRun, args: TJsonObject): TCaseRun => ({ ...run, parityCase: { ...run.parityCase, args } });

type TReasonCase = { name: string; evidence: Partial<TFunctionEvidence>; status: string; reasons: string[] };

const reasonCases: TReasonCase[] = [
  {
    name: "no handler",
    evidence: { hasHandler: false, runs: runs.map(withoutResult) },
    status: "not ported",
    reasons: ["no handler (14 cases ran on the old side)"],
  },
  { name: "no schema", evidence: { schema: undefined }, status: "not ported", reasons: ["no schema"] },
  { name: "no base case", evidence: { hasBaseCase: false }, status: "not ported", reasons: ["no base case"] },
  {
    name: "a failed case",
    evidence: { runs: [...runs, toRun({ name: "bad", verdict: "failed" })] },
    status: "failed",
    reasons: ["1 case failed"],
  },
  {
    name: "an unhandled case",
    evidence: { runs: [...runs, toRun({ name: "bad", verdict: "unhandled" })] },
    status: "failed",
    reasons: ["1 case unhandled"],
  },
  {
    name: "a case the handler never ran",
    evidence: { runs: [...runs, withoutResult(toRun({ name: "skipped" }))] },
    status: "failed",
    reasons: ["1 case unhandled"],
  },
  {
    name: "9 access and 4 recorded cases",
    evidence: { runs: [...accessRuns, ...countedRuns.slice(0, 4)] },
    status: "not ported",
    reasons: ["4 of at least 5 different recorded or written calls"],
  },
  {
    name: "one call written five times",
    evidence: {
      runs: [...accessRuns, ...[1, 2, 3, 4, 5].map((n) => withArgs(toRun({ name: `written: ${n}`, source: "written" }), { amount: 1 }))],
      requiredCodes: [],
    },
    status: "not ported",
    reasons: ["1 of at least 5 different recorded or written calls"],
  },
  {
    name: "a problem in the schema",
    evidence: { schema: z.object({}) },
    status: "not ported",
    reasons: ["args does not declare name"],
  },
  {
    name: "an unreadable permission check of the caller",
    evidence: { unreadablePermissions: [{ site: "app.x: app.require_permission(needed)", isCallerCheck: true }] },
    status: "not ported",
    reasons: ["unreadable permission check: app.x: app.require_permission(needed)"],
  },
  {
    name: "no recorded or written success",
    evidence: { runs: [...accessRuns, ...[1, 2, 3, 4, 5].map((n) => toRun({ name: `error ${n}`, oldOutcome: toError("not_found") }))] },
    status: "not ported",
    reasons: ["no recorded or written case succeeds"],
  },
  {
    name: "an unproduced code",
    evidence: { requiredCodes: ["not_found", "conflict", "trip.not_open"] },
    status: "not ported",
    reasons: ["no case produces conflict, trip.not_open"],
  },
  {
    name: "an unreadable error site",
    evidence: { unreadableSites: ["app.x: raise exception 'boom'"] },
    status: "not ported",
    reasons: ["unreadable error site: app.x: raise exception 'boom'"],
  },
  {
    name: "a failed access case",
    evidence: { runs: [...runs, toRun({ name: "access: rider", source: "access", verdict: "failed" })] },
    status: "failed",
    reasons: ["1 case failed", "1 access case did not pass"],
  },
  { name: "no access case at all", evidence: { runs: countedRuns }, status: "not ported", reasons: ["no access case ran"] },
  { name: "no race", evidence: { races: [] }, status: "not ported", reasons: ["no race in which the old function waits"] },
  {
    name: "a race that never waited",
    evidence: { races: [{ name: "automatic", fn: "pay", hasWaited: false, differences: [], notes: [] }] },
    status: "not ported",
    reasons: ["no race in which the old function waits"],
  },
  {
    name: "a race that differs beside one that passed",
    evidence: { races: [...portedEvidence.races, { name: "two payments", fn: "pay", hasWaited: true, differences: [difference], notes: [] }] },
    status: "not ported",
    reasons: ["race two payments differs: result: oracle 1, node 2"],
  },
];

const triggered: Partial<TFunctionEvidence> = { recorded: [{ name: "recorded 1", grounds: ["own_trigger"] }] };
const orphaned: Partial<TFunctionEvidence> = { recorded: [{ name: "recorded 1", grounds: ["orphan_login"] }] };
const orphanEntry: TExclusion = { fn: "pay", caseName: "recorded 1", reasonKind: "orphan_login", reason: "x", coveredBy: "written: a" };

const ORPHAN_PROBLEM =
  "only a call that failed on employees_id_fkey while a login account had no employee can be excluded for this reason, so this one still runs";

const orphanRecording: TRecording = {
  now: "2026-01-01T00:00:00.000Z",
  transactionTime: "2026-01-01T00:00:00.000Z",
  mode: "",
  outcome: { kind: "error", statusCode: 500, body: { code: "internal", message: "x" } },
  changes: [],
  hasOwnTriggers: false,
  hasOrphanLogin: true,
  oldError: { sqlstate: "23503", constraint: "employees_id_fkey" },
};

describe("buildReport pass bar", () => {
  it("calls a function ported when every condition holds", () => {
    const { functions } = toReport();
    expect(functions[0]).toMatchObject({ status: "ported", reasons: [], missingCodes: [], failures: [] });
    expect(functions[0]?.counts).toMatchObject({ recorded: { passed: 4, failed: 0, unhandled: 0 }, written: { passed: 1 }, access: { passed: 9 } });
  });

  it.each(reasonCases)("is not ported with $name", ({ evidence, status, reasons }) => {
    expect(toReport({ evidence }).functions[0]).toMatchObject({ status, reasons });
  });

  it("is not ported with an excluded call that nothing covers", () => {
    const exclusion: TExclusion = { fn: "pay", caseName: "recorded 1", reasonKind: "own_trigger", reason: "fault trigger" };
    const report = toReport({ evidence: triggered, exclusions: [exclusion] });
    expect(report.functions[0]).toMatchObject({ status: "not ported", reasons: ["1 excluded call without a valid coveredBy: recorded 1"] });
    expect(report.exclusions).toEqual([exclusion]);
    expect(toReport({ evidence: triggered, exclusions: [{ ...exclusion, coveredBy: "written: a" }] }).functions[0]?.status).toBe("ported");
  });

  it("notes the messages no case reached, and stays ported", () => {
    const raiseSites = [
      { code: "not_found" as const, message: "x" },
      { code: "not_found" as const, message: "Supplier not found." },
      { code: "conflict" as const, message: "x" },
      { code: "conflict" as const, message: "x" },
    ];

    expect(toReport({ evidence: { raiseSites } }).functions[0]).toMatchObject({
      status: "ported",
      notes: ['no case reached: not_found "Supplier not found."; conflict "x"'],
    });

    expect(toReport({ evidence: { raiseSites, hasHandler: false } }).functions[0]?.notes).toEqual([]);
  });

  it("notes a permission of another employee that comes from a variable, and stays ported", () => {
    const unreadablePermissions = [{ site: "app.x: app.employee_has_permission(e.id, wanted)", isCallerCheck: false }];

    expect(toReport({ evidence: { unreadablePermissions } }).functions[0]).toMatchObject({
      status: "ported",
      notes: ["permission check with a code from a variable: app.x: app.employee_has_permission(e.id, wanted)"],
    });
  });

  it("gives every reason that applies to a function without cases", () => {
    const evidence = { hasHandler: false, schema: undefined, hasBaseCase: false, runs: [], recorded: [], races: [] };

    expect(toReport({ evidence }).functions[0]?.reasons).toEqual([
      "no handler (0 cases ran on the old side)",
      "no schema",
      "no base case",
      "0 of at least 5 different recorded or written calls",
      "no recorded or written case succeeds",
      "no case produces not_found",
      "no race in which the old function waits",
    ]);
  });

  it("does not need a race or a code from a function without locks and codes", () => {
    expect(toReport({ evidence: { isLocking: false, races: [], requiredCodes: [] } }).functions[0]?.status).toBe("ported");
  });

  it("counts the codes push_ops stores in its results, for push_ops only", () => {
    const push = toRun({ name: "push", oldOutcome: { kind: "ok", result: { results: [{ status: "conflict", codes: ["conflict"] }, { status: "applied" }] } } });
    const evidence: Partial<TFunctionEvidence> = { requiredCodes: ["conflict"], runs: [...runs, push] };
    expect(toReport({ evidence: { ...evidence, fn: "push_ops" } }).functions[0]?.missingCodes).toEqual([]);
    expect(toReport({ evidence }).functions[0]?.missingCodes).toEqual(["conflict"]);
  });

  it("collects the recording differences", () => {
    const run = toRun({ name: "bad", verdict: "failed" });
    const report = toReport({ evidence: { runs: [...runs, { ...run, result: toRun({ name: "bad" }).result, recordingDifference: run.result }] } });
    expect(report.recordingDifferences).toEqual([run.result]);
  });
});

describe("buildReport exemptions", () => {
  const exemption: TExemption = { fn: "pay", code: "conflict", proof: "a.sql:1", reason: "cannot happen", closureHash: "h1" };
  const evidence: Partial<TFunctionEvidence> = { requiredCodes: ["not_found", "conflict"] };
  const WRONG_HASH = 'closureHash is not the hash of the old SQL as it is now: check that the proof holds, then set closureHash to "h1"';

  it("lets a valid entry stand in for a case", () => {
    const report = toReport({ evidence, exemptions: [exemption] });
    expect(report.functions[0]?.status).toBe("ported");
    expect(report.exemptions).toEqual([exemption]);
  });

  it.each([
    { name: "an old hash", entry: { closureHash: "h0" }, problem: WRONG_HASH },
    { name: "no hash yet", entry: { closureHash: "" }, problem: WRONG_HASH },
    { name: "a code that is not required", entry: { code: "trip.not_open" as const }, problem: "the function does not require this code" },
    { name: "a produced code", entry: { code: "not_found" as const }, problem: "a case produces this code" },
    { name: "an unknown function", entry: { fn: "gone" }, problem: "no such function" },
  ])("rejects an entry with $name", ({ entry, problem }) => {
    const report = toReport({ evidence, exemptions: [{ ...exemption, ...entry }] });
    expect(report.exemptions[0]?.problem).toBe(problem);
    expect(report.functions[0]).toMatchObject({ status: "not ported", missingCodes: ["conflict"] });
  });

  it("rejects an entry without its proof line", () => {
    const report = toReport({ evidence, exemptions: [exemption], hasProofFile: () => false });
    expect(report.exemptions[0]?.problem).toBe("the proof is not an existing path:line");
    expect(report.functions[0]?.status).toBe("not ported");
  });

  it.each(["unauthorized", "auth.role_not_held", "auth.role_forbidden"] as const)("rejects an entry for %s", (code) => {
    const report = toReport({ evidence: { requiredCodes: ["not_found", code] }, exemptions: [{ ...exemption, code }] });
    expect(report.exemptions[0]?.problem).toBe("login and permission codes cannot be exempted");
    expect(report.functions[0]?.missingCodes).toEqual([code]);
  });

  it("lists an entry of a function outside a partial run without a problem", () => {
    const entry = { ...exemption, fn: "other" };
    expect(toReport({ exemptions: [entry], isFullRun: false }).exemptions).toEqual([entry]);
  });
});

describe("buildReport exclusions", () => {
  it("rejects a name that was not recorded", () => {
    const { exclusions } = toReport({ exclusions: [{ fn: "pay", caseName: "gone", reasonKind: "own_trigger", reason: "x", coveredBy: "y" }] });
    expect(exclusions[0]?.problem).toBe("no recorded case has this name");
  });

  it("rejects a call recorded without a trigger of the test", () => {
    const report = toReport({ exclusions: [{ ...orphanEntry, reasonKind: "own_trigger" }] });
    expect(report.exclusions[0]?.problem).toBe("only a call recorded under the test's own trigger can be excluded, so this one still runs");
    expect(report.functions[0]?.status).toBe("not ported");
  });

  it.each([
    { name: "does not exist", coveredBy: "written: gone", evidence: {} },
    { name: "is not a written one", coveredBy: "recorded 2", evidence: {} },
    { name: "failed", coveredBy: "written: b", evidence: { runs: [...runs, toRun({ name: "written: b", source: "written", verdict: "failed" })] } },
    { name: "the handler never ran", coveredBy: "written: b", evidence: { runs: [...runs, withoutResult(toRun({ name: "written: b", source: "written" }))] } },
  ])("rejects an entry whose covering case $name", ({ coveredBy, evidence }) => {
    const exclusion: TExclusion = { fn: "pay", caseName: "recorded 1", reasonKind: "own_trigger", reason: "x", coveredBy };
    const report = toReport({ evidence: { ...triggered, ...evidence }, exclusions: [exclusion] });
    expect(report.exclusions[0]?.problem).toBe(`no written case "${coveredBy}" ran and passed`);
    expect(report.functions[0]?.reasons).toContain("1 excluded call without a valid coveredBy: recorded 1");
  });

  it("rejects an unknown function in a full run only", () => {
    const entry: TExclusion = { fn: "gone", caseName: "a", reasonKind: "own_trigger", reason: "x" };
    expect(toReport({ exclusions: [entry] }).exclusions[0]?.problem).toBe("no such function");
    expect(toReport({ exclusions: [entry], isFullRun: false }).exclusions).toEqual([entry]);
  });

  it("adds a call recorded under the test's own trigger that is not listed", () => {
    const report = toReport({ evidence: triggered });
    expect(report.exclusions).toMatchObject([{ fn: "pay", caseName: "recorded 1", problem: "not on the exclusion list" }]);
    expect(report.functions[0]?.status).toBe("not ported");
    const listed = toReport({ evidence: triggered, exclusions: [{ fn: "pay", caseName: "recorded 1", reasonKind: "own_trigger", reason: "x" }] });
    expect(listed.exclusions).toHaveLength(1);
    expect(listed.exclusions[0]?.problem).toBeUndefined();
  });

  it("accepts an orphan entry whose call has the grounds and whose written case passed", () => {
    const report = toReport({ evidence: orphaned, exclusions: [orphanEntry] });
    expect(report.exclusions).toEqual([orphanEntry]);
    expect(report.functions[0]?.status).toBe("ported");
    expect(toExitCode({ report, handledFunctions: new Set(["pay"]) })).toBe(0);
  });

  it.each<{ name: string; change: Partial<TRecording> }>([
    { name: "a successful call", change: { outcome: { kind: "ok", result: null } } },
    { name: "a call with another error", change: { oldError: { sqlstate: "23505", constraint: "employees_username_unique" } } },
  ])("refuses an orphan entry for $name and fails the run", ({ change }) => {
    const grounds = toExclusionGrounds({ ...orphanRecording, ...change });
    const report = toReport({ evidence: { recorded: [{ name: "recorded 1", grounds }] }, exclusions: [orphanEntry] });
    expect(report.exclusions[0]?.problem).toBe(ORPHAN_PROBLEM);
    expect(report.functions[0]?.status).toBe("not ported");
    expect(toExitCode({ report, handledFunctions: new Set() })).toBe(1);
  });

  it("refuses an orphan entry that matches no recorded call and fails the run", () => {
    const report = toReport({ evidence: orphaned, exclusions: [{ ...orphanEntry, caseName: "gone" }] });
    expect(report.exclusions[0]?.problem).toBe("no recorded case has this name");
    expect(toExitCode({ report, handledFunctions: new Set() })).toBe(1);
  });

  it.each(["written: gone", ""])('refuses an orphan entry covered by "%s", which is no passed written case', (coveredBy) => {
    const report = toReport({ evidence: orphaned, exclusions: [{ ...orphanEntry, coveredBy }] });
    expect(report.exclusions[0]?.problem).toBe(`no written case "${coveredBy}" ran and passed`);
    expect(report.functions[0]?.status).toBe("not ported");
    expect(toExitCode({ report, handledFunctions: new Set() })).toBe(1);
  });

  it("does not add an unlisted call that only has the orphan grounds", () => {
    expect(toReport({ evidence: orphaned }).exclusions).toEqual([]);
  });
});
