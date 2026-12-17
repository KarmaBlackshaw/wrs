import { describe, expect, it } from "vitest";
import { isEarlyRelease } from "../../../src/rules/isEarlyRelease.ts";

const TODAY = "2030-06-15";

const CASES = [
  { name: "never delivered", nextDueOn: null, expected: false },
  { name: "overdue", nextDueOn: "2030-06-14", expected: false },
  { name: "due today", nextDueOn: "2030-06-15", expected: false },
  { name: "due tomorrow", nextDueOn: "2030-06-16", expected: true },
  { name: "due next year", nextDueOn: "2031-01-01", expected: true },
] as const;

describe("isEarlyRelease", () => {
  it.each(CASES)("$name", ({ nextDueOn, expected }) => {
    expect(isEarlyRelease({ nextDueOn }, TODAY)).toBe(expected);
  });
});
