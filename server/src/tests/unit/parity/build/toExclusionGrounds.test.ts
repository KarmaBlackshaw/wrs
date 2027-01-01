import { describe, expect, it } from "vitest";
import { toExclusionGrounds } from "../../../parity/build/toExclusionGrounds.ts";
import type { TRecording } from "../../../parity/types.ts";

const NOW = "2026-12-30T10:00:00.000Z";

const failure = { kind: "error", statusCode: 500, body: { code: "internal", message: "x" } } as const;

const orphanFailure: TRecording = {
  now: NOW,
  transactionTime: NOW,
  mode: "",
  outcome: failure,
  changes: [],
  hasOwnTriggers: false,
  hasOrphanLogin: true,
  oldError: { sqlstate: "23503", constraint: "employees_id_fkey" },
};

describe("toExclusionGrounds", () => {
  it("gives orphan_login for a failure on employees_id_fkey while a login had no employee", () => {
    expect(toExclusionGrounds(orphanFailure)).toEqual(["orphan_login"]);
  });

  it.each<{ name: string; change: Partial<TRecording> }>([
    { name: "a successful call", change: { outcome: { kind: "ok", result: null } } },
    { name: "another SQLSTATE", change: { oldError: { sqlstate: "23505", constraint: "employees_id_fkey" } } },
    { name: "23503 on another constraint", change: { oldError: { sqlstate: "23503", constraint: "employees_role_id_fkey" } } },
    { name: "23503 without a constraint", change: { oldError: { sqlstate: "23503" } } },
    { name: "the right error while every login had an employee", change: { hasOrphanLogin: false } },
  ])("refuses $name", ({ change }) => {
    expect(toExclusionGrounds({ ...orphanFailure, ...change })).toEqual([]);
  });

  it("gives own_trigger for a call under the test's own trigger, and both when both hold", () => {
    expect(toExclusionGrounds({ ...orphanFailure, hasOwnTriggers: true, hasOrphanLogin: false })).toEqual(["own_trigger"]);
    expect(toExclusionGrounds({ ...orphanFailure, hasOwnTriggers: true })).toEqual(["own_trigger", "orphan_login"]);
  });

  it("gives nothing for a case that was not recorded", () => {
    expect(toExclusionGrounds(undefined)).toEqual([]);
  });
});
