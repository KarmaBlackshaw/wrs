import { describe, expect, it } from "vitest";
import { settingWriteSchema } from "../../src/setting.ts";

describe("settingWriteSchema", () => {
  it("reports the date before the value", () => {
    const { error } = settingWriteSchema.safeParse({ key: "pto.daysPerYear", value: -1, effectiveFrom: "0000-01-01" });

    expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["effectiveFrom", "value"]);
  });

  it.each([
    ["pay.baseRate", { rider: 1, cashier: 2, washer: 3, helper: 4 }],
    ["water.tdsRangePpm", { min: 1, max: 2 }],
  ])("drops the extra keys of %s", (key, value) => {
    const body = settingWriteSchema.parse({ key, value: { ...value, extra: 5 }, effectiveFrom: "2027-01-04" });

    expect(body.value).toEqual(value);
  });
});
