import { expect, it } from "vitest";
import { planFunction } from "../../../parity/build/planFunction.ts";
import type { TExclusion, TParityCase, TRecording } from "../../../parity/types.ts";
import { toFunction } from "../oldSql/support/toFunction.ts";

const NOW = "2026-12-30T10:00:00.000Z";

const toRecorded = (name: string, hasOwnTriggers: boolean, change: Partial<TRecording> = {}): TParityCase => ({
  name,
  fn: "pay",
  source: "recorded",
  args: {},
  now: NOW,
  stateHash: "base",
  sequences: {},
  recording: {
    now: NOW,
    transactionTime: NOW,
    mode: "",
    outcome: { kind: "ok", result: null },
    changes: [],
    hasOwnTriggers,
    hasOrphanLogin: false,
    ...change,
  },
});

it("leaves out only a listed call that was recorded under the test's own trigger", () => {
  const { cases } = planFunction({
    fn: "pay",
    objects: [toFunction({ name: "api.pay", body: "begin null; end;" })],
    signature: { args: [] },
    recorded: [toRecorded("plain", false), toRecorded("triggered", true), toRecorded("unlisted", true)],
    functionCases: undefined,
    exclusions: ["plain", "triggered"].map((caseName): TExclusion => ({ fn: "pay", caseName, reasonKind: "own_trigger", reason: "x" })),
    startedAt: NOW,
  });

  expect(cases.flatMap(({ name, source }) => (source === "recorded" ? [name] : []))).toEqual(["plain", "unlisted"]);
});

it("leaves out a listed orphan call only when it failed on employees_id_fkey", () => {
  const orphan: Partial<TRecording> = {
    outcome: { kind: "error", statusCode: 500, body: { code: "internal", message: "x" } },
    hasOrphanLogin: true,
    oldError: { sqlstate: "23503", constraint: "employees_id_fkey" },
  };

  const names = ["orphan", "successful", "another error"];

  const { cases } = planFunction({
    fn: "pay",
    objects: [toFunction({ name: "api.pay", body: "begin null; end;" })],
    signature: { args: [] },
    recorded: [
      toRecorded("orphan", false, orphan),
      toRecorded("successful", false, { hasOrphanLogin: true }),
      toRecorded("another error", false, { ...orphan, oldError: { sqlstate: "23505", constraint: "employees_username_unique" } }),
      toRecorded("unlisted", false, orphan),
    ],
    functionCases: undefined,
    exclusions: names.map((caseName): TExclusion => ({ fn: "pay", caseName, reasonKind: "orphan_login", reason: "x", coveredBy: "written: a" })),
    startedAt: NOW,
  });

  expect(cases.flatMap(({ name, source }) => (source === "recorded" ? [name] : []))).toEqual(["successful", "another error", "unlisted"]);
});
