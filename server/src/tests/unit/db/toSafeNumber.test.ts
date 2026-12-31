import { describe, expect, test } from "vitest";
import { toSafeNumber } from "../../../db/toSafeNumber.ts";

describe("toSafeNumber", () => {
  test.each([
    { text: "0", value: 0 },
    { text: "-12.50", value: -12.5 },
    { text: "9007199254740991", value: Number.MAX_SAFE_INTEGER },
    { text: "-9007199254740991", value: Number.MIN_SAFE_INTEGER },
  ])("reads $text", ({ text, value }) => {
    expect(toSafeNumber(text)).toBe(value);
  });

  test.each(["9007199254740992", "-9007199254740993", "NaN", "Infinity", "-Infinity"])("refuses %s", (text) => {
    expect(() => toSafeNumber(text)).toThrow(RangeError);
  });
});
