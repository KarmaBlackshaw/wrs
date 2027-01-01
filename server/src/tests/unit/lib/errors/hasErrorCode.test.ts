import { describe, expect, test } from "vitest";
import { hasErrorCode } from "../../../../lib/errors/hasErrorCode.ts";

describe("hasErrorCode", () => {
  test.each([
    { name: "an error with that code", error: Object.assign(new Error("gone"), { code: "ENOENT" }), expected: true },
    { name: "an error with another code", error: Object.assign(new Error("busy"), { code: "EBUSY" }), expected: false },
    { name: "an error without a code", error: new Error("plain"), expected: false },
    { name: "a plain object with that code", error: { code: "ENOENT" }, expected: false },
    { name: "undefined", error: undefined, expected: false },
  ])("is $expected for $name", ({ error, expected }) => {
    expect(hasErrorCode(error, "ENOENT")).toBe(expected);
  });
});
