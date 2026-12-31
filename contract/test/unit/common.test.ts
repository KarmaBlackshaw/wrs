import { describe, expect, it } from "vitest";
import { trimmedTextSchema } from "../../src/common.ts";

describe("trimmedTextSchema", () => {
  it("counts the limits in code points", () => {
    const schema = trimmedTextSchema({ min: 2, max: 3 });

    expect(schema.safeParse("😀").success).toBe(false);
    expect(schema.safeParse("😀😀").success).toBe(true);
    expect(schema.safeParse("😀😀😀").success).toBe(true);
    expect(schema.safeParse("😀😀😀😀").success).toBe(false);
  });
});
