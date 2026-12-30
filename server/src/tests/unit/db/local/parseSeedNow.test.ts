import { describe, expect, test } from "vitest";
import { parseSeedNow } from "../../../../db/local/parseSeedNow.ts";

const INVALID = "--now must be an ISO time, such as 2026-12-15T09:00:00Z";

describe("parseSeedNow", () => {
  test("gives nothing without arguments", () => {
    expect(parseSeedNow([])).toBeUndefined();
  });

  test.each([
    { args: ["--now", "2026-12-15T09:00:00Z"], iso: "2026-12-15T09:00:00.000Z" },
    { args: ["--now=2026-12-15T17:00:00+08:00"], iso: "2026-12-15T09:00:00.000Z" },
    { args: ["--now", "2026-12-15T09:00:00.250Z"], iso: "2026-12-15T09:00:00.250Z" },
  ])("reads $args", ({ args, iso }) => {
    expect(parseSeedNow(args)?.toISOString()).toBe(iso);
  });

  test.each(["nope", "", "2026-12-15", "2026-12-15T09:00:00", "2026-02-30T09:00:00Z"])("refuses --now %j", (now) => {
    expect(() => parseSeedNow(["--now", now])).toThrow(INVALID);
  });

  test.each([{ args: ["--now"] }, { args: ["--later", "x"] }, { args: ["2026-12-15T09:00:00Z"] }])("refuses $args", ({ args }) => {
    expect(() => parseSeedNow(args)).toThrow(TypeError);
  });
});
