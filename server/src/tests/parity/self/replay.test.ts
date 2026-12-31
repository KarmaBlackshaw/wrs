import { expect, inject, test } from "vitest";
import { exclusions } from "../exclusions.ts";
import { recordCalls } from "../record/recordCalls.ts";
import { formatCaseRun } from "../run/formatCaseRun.ts";
import { runCases } from "../run/runCases.ts";
import { toRecordedCases } from "../run/toRecordedCases.ts";

test("every call recorded from the push_ops test files gives the same answer and rows when it is replayed", async () => {
  const serverUrl = inject("oracleUrl");
  const templates = inject("parityTemplates");
  const { states, calls } = await recordCalls({ serverUrl, oracleTemplate: templates.oracle, functions: ["push_ops"] });
  const excluded = new Set(exclusions.map(({ fn, caseName }) => `${fn}, ${caseName}`));
  const cases = toRecordedCases(calls).filter(({ fn, name }) => !excluded.has(`${fn}, ${name}`));

  const runs = await runCases({ serverUrl, templates, cases, states, target: new Map(), casesByFunction: {} });
  const different = runs.filter(({ recordingDifference, result }) => recordingDifference != null || result != null);

  expect(calls.filter(({ isNested }) => isNested)).toHaveLength(8);
  expect(cases).toHaveLength(calls.length - exclusions.filter(({ fn }) => fn === "push_ops").length);
  expect(runs.filter(({ oldOutcome }) => oldOutcome == null)).toEqual([]);
  expect(different.map(formatCaseRun)).toEqual([]);
});
