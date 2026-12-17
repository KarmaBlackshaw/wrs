import { describe, expect, it } from "vitest";
import { dueStatus } from "../../../src/rules/dueStatus.ts";

const TODAY = "2030-06-15";

const CASES = [
  { name: "never delivered", nextDueOn: null, expected: "due" },
  { name: "due today", nextDueOn: "2030-06-15", expected: "due" },
  { name: "due yesterday", nextDueOn: "2030-06-14", expected: "overdue" },
  { name: "due tomorrow", nextDueOn: "2030-06-16", expected: "not_due" },
  { name: "due a week out", nextDueOn: "2030-06-22", expected: "not_due" },
  { name: "overdue across the year boundary", nextDueOn: "2029-12-08", expected: "overdue" },
] as const;

describe("dueStatus", () => {
  it.each(CASES)("$name", ({ nextDueOn, expected }) => {
    expect(dueStatus({ nextDueOn }, TODAY)).toBe(expected);
  });
});
