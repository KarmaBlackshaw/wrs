import { describe, expect, it } from "vitest";
import { toMicroseconds } from "../../../parity/time/toMicroseconds.ts";

describe("toMicroseconds", () => {
  it("reads the same instant across separator and offset spellings", () => {
    const utc = toMicroseconds("2026-12-30T10:00:00.123456+00:00");
    expect(toMicroseconds("2026-12-30 10:00:00.123456+00")).toBe(utc);
    expect(toMicroseconds("2026-12-30T18:00:00.123456+08:00")).toBe(utc);
  });

  it("keeps all six fraction digits", () => {
    const whole = toMicroseconds("2026-12-30T10:00:00.123456+00:00");
    expect(toMicroseconds("2026-12-30T10:00:00.123Z")).toBe((whole ?? NaN) - 456);
  });

  it("returns undefined for anything that is not one whole timestamp", () => {
    expect(toMicroseconds("2026-12-30")).toBeUndefined();
    expect(toMicroseconds("abc")).toBeUndefined();
    expect(toMicroseconds("2026-02-30T10:00:00Z")).toBeUndefined();
    expect(toMicroseconds("2026-12-30T10:00:00+0800")).toBeUndefined();
  });
});
