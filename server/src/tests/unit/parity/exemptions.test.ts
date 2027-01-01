import { describe, expect, it } from "vitest";
import { exemptions } from "../../parity/exemptions.ts";

describe("exemptions", () => {
  it("has only the entries a reviewer has accepted", () => {
    expect(exemptions.map(({ fn, code }) => `${fn} ${code}`)).toEqual([
      "update_employee reference.not_found",
      "update_receipt file.type_not_allowed",
      "create_customer customer.interval_required",
      "create_customer not_found",
    ]);
  });
});
