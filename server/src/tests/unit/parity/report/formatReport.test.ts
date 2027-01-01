import { describe, expect, it } from "vitest";
import { formatCaseResult } from "../../../parity/report/formatCaseResult.ts";
import { formatReport } from "../../../parity/report/formatReport.ts";
import { portedEvidence } from "./support/portedEvidence.ts";
import { toReport } from "./support/toReport.ts";
import { toRun } from "./support/toRun.ts";

describe("formatReport", () => {
  it("prints a clean report", () => {
    expect(formatReport(toReport()).split("\n")).toEqual([
      "1 of 1 ported",
      "pay: ported",
      "  cases: 4 recorded, 1 written, 9 access, 0 clock, 0 generated",
      "Failures: none",
      "Drift: none",
      "Recording differences: none",
      "Exemptions: none",
      "Exclusions: none",
      "Ignored keys: none",
      "1.3 s",
    ]);
  });

  it("prints no case counts for a function without a handler", () => {
    expect(formatReport(toReport({ evidence: { hasHandler: false } }))).not.toContain("  cases:");
  });

  it("prints at most 5 failures of a function, then the count", () => {
    const failed = [1, 2, 3, 4, 5, 6, 7].map((n) => toRun({ name: `bad ${n}`, verdict: "failed" }));
    const text = formatReport(toReport({ evidence: { runs: [...portedEvidence.runs, ...failed] } }));
    expect(text).toContain("0 of 1 ported\npay: failed: 7 cases failed\n");
    expect(text).toContain('Failures: 7\n  pay, bad 1: failed\n    rows bad 1 amount: oracle 125, node 124\n    npm run parity -- pay --case "bad 1"');
    expect(text).toContain("bad 5");
    expect(text).not.toContain("bad 6");
    expect(text).toContain("  5 of 7 failures shown");
  });

  it("prints the message of an unhandled case", () => {
    const text = formatReport(toReport({ evidence: { runs: [...portedEvidence.runs, toRun({ name: "bad", verdict: "unhandled" })] } }));
    expect(text).toContain("  pay, bad: unhandled\n    connection lost");
  });

  it("shows the excluded call of a ported function with its reason", () => {
    const text = formatReport(
      toReport({
        evidence: { recorded: [{ name: "recorded 1", grounds: ["orphan_login"] }] },
        exclusions: [{ fn: "pay", caseName: "recorded 1", reasonKind: "orphan_login", reason: "login without an employee", coveredBy: "written: a" }],
      })
    );

    expect(text).toContain("1 of 1 ported\npay: ported\n");
    expect(text).toContain("Exclusions: 1\n  pay, recorded 1: login without an employee, covered by written: a\n");
  });

  it("prints every ignored key with its condition and problem", () => {
    const text = formatReport(
      toReport({
        ignoredKeys: [
          { fn: "gone", path: "body.extra", reason: "never read", closureHash: "h" },
          { fn: "gone", path: "body.counted", when: { path: "body.kind", value: "restock" }, reason: "not read", closureHash: "h" },
        ],
      })
    );

    expect(text).toContain(
      'Ignored keys: 2\n  gone body.extra: never read INVALID: no such function\n  gone body.counted when body.kind is "restock": not read INVALID: no such function\n'
    );
  });

  it("prints drift, every exemption and every exclusion with its problem", () => {
    const text = formatReport(
      toReport({
        drift: [{ object: "function app.page_bounds", change: "changed", functions: ["list_sales", "get_me"] }],
        exemptions: [{ fn: "gone", code: "conflict", proof: "a.sql:1", reason: "cannot happen", closureHash: "h" }],
        exclusions: [{ fn: "pay", caseName: "recorded 1", reasonKind: "own_trigger", reason: "fault trigger" }],
      })
    );
    expect(text).toContain("  function app.page_bounds: changed, reached by list_sales, get_me");
    expect(text).toContain("  gone conflict (a.sql:1): cannot happen INVALID: no such function");
    expect(text).toContain("  pay, recorded 1: fault trigger, not covered");
  });
});

describe("formatCaseResult", () => {
  it("prints every difference and note", () => {
    const { parityCase } = toRun({ name: "one" });

    const differences = [
      { path: "a", oracle: "1", node: "2" },
      { path: "b", oracle: "3", node: "4" },
    ];
    const text = formatCaseResult({ parityCase, verdict: "failed", differences, notes: ["extra lock"] });
    expect(text).toBe("pay, one: failed\n  a: oracle 1, node 2\n  b: oracle 3, node 4\n  note: extra lock");
  });
});
