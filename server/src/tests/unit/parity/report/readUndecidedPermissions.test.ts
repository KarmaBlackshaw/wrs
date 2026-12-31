import { describe, expect, it } from "vitest";
import { readUndecidedPermissions } from "../../../parity/report/readUndecidedPermissions.ts";
import type { TCaseRun, TJson, TOutcome, TPermissionChange } from "../../../parity/types.ts";
import { toError } from "./support/toError.ts";
import { toRun } from "./support/toRun.ts";

const permissions = ["payroll.view", "sales.view"].map((code) => ({ code, workspace: "owner" }));

const toOk = (result: TJson): TOutcome => ({ kind: "ok", result });
const origin = toRun({ name: "written: a", source: "written", oldOutcome: toOk({ total: 1 }) });

const toChanged = (oldOutcome: TOutcome, change: Partial<TPermissionChange> = {}): TCaseRun => {
  const permission: TPermissionChange = { code: "payroll.view", kept: "all but", origin: "written: a", ...change };
  const run = toRun({ name: `access: ${permission.kept} ${permission.code}`, source: "access", oldOutcome });

  return { ...run, parityCase: { ...run.parityCase, permission } };
};

describe("readUndecidedPermissions", () => {
  it.each([
    { name: "an error", oldOutcome: toError("auth.role_forbidden") },
    { name: "another response", oldOutcome: toOk({ total: null }) },
  ])("leaves out a permission whose loss gives $name", ({ oldOutcome }) => {
    expect(readUndecidedPermissions({ permissions, runs: [origin, toChanged(oldOutcome)] })).toEqual(["sales.view"]);
  });

  it("lists a permission whose loss changes nothing", () => {
    expect(readUndecidedPermissions({ permissions, runs: [origin, toChanged(toOk({ total: 1 }))] })).toEqual(["payroll.view", "sales.view"]);
  });

  it("does not count a change from keeping only that permission", () => {
    const runs = [origin, toChanged(toError("auth.role_forbidden"), { kept: "only" })];

    expect(readUndecidedPermissions({ permissions, runs })).toContain("payroll.view");
  });

  it("does not count a case without an answer, or one whose origin did not run", () => {
    const { oldOutcome, ...unanswered } = toChanged(toOk(null));

    expect(readUndecidedPermissions({ permissions, runs: [origin, unanswered] })).toContain("payroll.view");
    expect(readUndecidedPermissions({ permissions, runs: [toChanged(toOk(null))] })).toContain("payroll.view");
  });

  it("does not count new ids and the time of the call as a change", () => {
    const toAnswer = (digit: string) => toOk({ id: `${digit.repeat(8)}-0000-4000-8000-000000000001`, serverNow: `2026-01-01T00:00:0${digit}.000Z` });
    const before = { ...origin, oldOutcome: toAnswer("1") };

    expect(readUndecidedPermissions({ permissions, runs: [before, toChanged(toAnswer("2"))] })).toContain("payroll.view");
  });
});
