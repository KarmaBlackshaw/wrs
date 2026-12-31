import { expect, it } from "vitest";
import { planFunction } from "../../../parity/build/planFunction.ts";
import type { TParityCase } from "../../../parity/types.ts";
import { toFunction } from "../oldSql/support/toFunction.ts";

const NOW = "2026-12-30T10:00:00.000Z";

const toRecorded = (name: string, hasOwnTriggers: boolean): TParityCase => ({
  name,
  fn: "pay",
  source: "recorded",
  args: {},
  now: NOW,
  stateHash: "base",
  sequences: {},
  recording: { now: NOW, transactionTime: NOW, mode: "", outcome: { kind: "ok", result: null }, changes: [], hasOwnTriggers },
});

it("leaves out only a listed call that was recorded under the test's own trigger", () => {
  const { cases } = planFunction({
    fn: "pay",
    objects: [toFunction({ name: "api.pay", body: "begin null; end;" })],
    signature: { args: [] },
    recorded: [toRecorded("plain", false), toRecorded("triggered", true), toRecorded("unlisted", true)],
    functionCases: undefined,
    exclusions: ["plain", "triggered"].map((caseName) => ({ fn: "pay", caseName, reason: "x" })),
    startedAt: NOW,
  });

  expect(cases.flatMap(({ name, source }) => (source === "recorded" ? [name] : []))).toEqual(["plain", "unlisted"]);
});
