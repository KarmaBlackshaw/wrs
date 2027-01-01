import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toExitCode } from "../../../parity/report/toExitCode.ts";
import type { TCaseRun, TCaseSource, TFunctionEvidence, TIgnoredKey, TJsonObject, TOutcome } from "../../../parity/types.ts";
import { portedEvidence } from "./support/portedEvidence.ts";
import { toError } from "./support/toError.ts";
import { toReport } from "./support/toReport.ts";
import { toRun } from "./support/toRun.ts";

type TCall = { args: TJsonObject; source?: TCaseSource; oldOutcome?: TOutcome };

const schema = z.object({
  name: z.string().optional(),
  body: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("restock"), qty: z.int() }),
      z.object({ kind: z.literal("stock_take"), counted: z.int() }),
      z.object({ kind: z.literal("waste"), qty: z.int() }),
    ])
    .optional(),
  lines: z.array(z.object({ qty: z.int() })).optional(),
});

const toCall = ({ args, source, oldOutcome }: TCall, index: number): TCaseRun => {
  const run = toRun({ name: `call ${index}`, source, oldOutcome });

  return { ...run, parityCase: { ...run.parityCase, args } };
};

const toEvidence = (...calls: TCall[]): Partial<TFunctionEvidence> => ({ schema, runs: [...portedEvidence.runs, ...calls.map(toCall)] });

const extraEntry: TIgnoredKey = { fn: "pay", path: "body.extra", reason: "never read", closureHash: "h1" };
const countedEntry: TIgnoredKey = { ...extraEntry, path: "body.counted", when: { path: "body.kind", value: "restock" } };

const extraCall: TCall = { args: { body: { kind: "restock", qty: 1, extra: "x" } } };
const restockCall: TCall = { args: { body: { kind: "restock", qty: 1, counted: 99 } } };
const wasteCall: TCall = { args: { body: { kind: "waste", qty: 1, counted: 99 } } };

const EXTRA_REASON = "args does not declare body.extra";
const NOT_SENT = "no recorded call that the old function accepts sends this key";
const WRONG_HASH = 'closureHash is not the hash of the old SQL as it is now: check that it still ignores the key, then set closureHash to "h1"';

describe("buildReport ignored keys", () => {
  it("silences the reason of a valid entry", () => {
    const report = toReport({ evidence: toEvidence(extraCall), ignoredKeys: [extraEntry] });

    expect(report.functions[0]).toMatchObject({ status: "ported", reasons: [] });
    expect(report.ignoredKeys).toEqual([extraEntry]);
    expect(toExitCode({ report, handledFunctions: new Set(["pay"]) })).toBe(0);
  });

  it("silences the key in a written call that the entry matches", () => {
    const report = toReport({ evidence: toEvidence(extraCall, { ...extraCall, source: "written" }), ignoredKeys: [extraEntry] });

    expect(report.functions[0]).toMatchObject({ status: "ported", reasons: [] });
  });

  it("takes a path inside a list as it is printed", () => {
    const entry: TIgnoredKey = { ...extraEntry, path: "lines.*.unit" };
    const report = toReport({ evidence: toEvidence({ args: { lines: [{ qty: 1 }, { qty: 2, unit: "pc" }] } }), ignoredKeys: [entry] });

    expect(report.functions[0]).toMatchObject({ status: "ported", reasons: [] });
    expect(report.ignoredKeys).toEqual([entry]);
  });

  it("keeps the reason that the schema refuses the call", () => {
    const strict = z.object({ name: z.string().optional(), body: z.strictObject({ kind: z.string(), qty: z.int() }).optional() });
    const report = toReport({ evidence: { ...toEvidence(extraCall), schema: strict }, ignoredKeys: [extraEntry] });

    expect(report.functions[0]?.reasons).toEqual([expect.stringMatching(/^args refuses 1 call the old function accepts/)]);
  });

  it("keeps a second undeclared key reported", () => {
    const call: TCall = { args: { body: { kind: "restock", qty: 1, extra: "x", other: 1 } } };
    const report = toReport({ evidence: toEvidence(call), ignoredKeys: [extraEntry] });

    expect(report.functions[0]?.reasons).toEqual(["args does not declare body.other"]);
    expect(report.ignoredKeys).toEqual([extraEntry]);
  });

  it("silences a key where the call meets the condition", () => {
    const report = toReport({ evidence: toEvidence(restockCall), ignoredKeys: [countedEntry] });

    expect(report.functions[0]).toMatchObject({ status: "ported", reasons: [] });
    expect(report.ignoredKeys).toEqual([countedEntry]);
  });

  it("keeps the same key reported from a call that does not meet the condition", () => {
    const report = toReport({ evidence: toEvidence(restockCall, wasteCall), ignoredKeys: [countedEntry] });

    expect(report.functions[0]?.reasons).toEqual(["args does not declare body.counted"]);
    expect(report.ignoredKeys).toEqual([countedEntry]);
  });

  it("does not take a value of another type as the one of the condition", () => {
    const entry: TIgnoredKey = { ...extraEntry, when: { path: "body.qty", value: "1" } };
    const report = toReport({ evidence: toEvidence(extraCall), ignoredKeys: [entry] });

    expect(report.ignoredKeys[0]?.problem).toBe(`${NOT_SENT} with body.qty "1"`);
  });

  it.each<{ name: string; entry?: Partial<TIgnoredKey>; call: TCall; problem: string }>([
    { name: "a key that no call sends", entry: { path: "body.gone" }, call: extraCall, problem: NOT_SENT },
    { name: "a key that only a written call sends", call: { ...extraCall, source: "written" }, problem: NOT_SENT },
    { name: "a key that only a generated call sends", call: { ...extraCall, source: "generated" }, problem: NOT_SENT },
    { name: "a key that only a refused call sends", call: { ...extraCall, oldOutcome: toError("validation") }, problem: NOT_SENT },
    {
      name: "a condition that no sending call meets",
      entry: { when: { path: "body.kind", value: "waste" } },
      call: extraCall,
      problem: `${NOT_SENT} with body.kind "waste"`,
    },
    { name: "a key that the schema declares", entry: { path: "body.qty" }, call: extraCall, problem: "args declares this key for these calls" },
    { name: "an old hash", entry: { closureHash: "h0" }, call: extraCall, problem: WRONG_HASH },
    { name: "no hash yet", entry: { closureHash: "" }, call: extraCall, problem: WRONG_HASH },
    { name: "an unknown function", entry: { fn: "gone" }, call: extraCall, problem: "no such function" },
  ])("rejects an entry with $name and fails the run", ({ entry, call, problem }) => {
    const report = toReport({ evidence: toEvidence(call), ignoredKeys: [{ ...extraEntry, ...entry }] });

    expect(report.ignoredKeys[0]?.problem).toBe(problem);
    expect(toExitCode({ report, handledFunctions: new Set() })).toBe(1);
  });

  it.each<{ name: string; entry: Partial<TIgnoredKey>; call: TCall }>([
    { name: "an old hash", entry: { closureHash: "h0" }, call: extraCall },
    { name: "no recorded call", entry: {}, call: { ...extraCall, source: "written" } },
    { name: "a condition no call meets", entry: { when: { path: "body.kind", value: "waste" } }, call: extraCall },
  ])("silences nothing with an entry that has $name", ({ entry, call }) => {
    const report = toReport({ evidence: toEvidence(call), ignoredKeys: [{ ...extraEntry, ...entry }] });

    expect(report.functions[0]).toMatchObject({ status: "not ported", reasons: [EXTRA_REASON] });
  });

  it("silences nothing with an entry of another function", () => {
    const run = toRun({ name: "extra" });
    const runs = [...portedEvidence.runs, { ...run, parityCase: { ...run.parityCase, args: { extra: "x" } } }];
    const ignoredKeys = [{ fn: "other", path: "extra", reason: "never read", closureHash: "h1" }];

    const report = toReport({ evidence: { runs }, ignoredKeys, isFullRun: false });

    expect(report.functions[0]?.reasons).toEqual(["args does not declare extra"]);
  });

  it("does not ask a function without a schema whether it declares the key", () => {
    const report = toReport({ evidence: { ...toEvidence(extraCall), schema: undefined }, ignoredKeys: [extraEntry] });

    expect(report.ignoredKeys).toEqual([extraEntry]);
  });

  it("lists an entry of a function outside a partial run without a problem", () => {
    const entry = { ...extraEntry, fn: "other" };

    expect(toReport({ ignoredKeys: [entry], isFullRun: false }).ignoredKeys).toEqual([entry]);
  });
});
