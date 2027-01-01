import { describe, expect, it } from "vitest";
import { employeeCreateSchema, employeeUpdateSchema, payPlanCreateSchema } from "../../src/employee.ts";

const toCreateBody = (overrides: Record<string, unknown> = {}) => ({
  firstName: "Ana",
  lastName: "Cruz",
  username: "ana",
  password: "x".repeat(8),
  roleId: "00000000-0000-4000-a000-000000000001",
  hireDate: "2027-01-04",
  ...overrides,
});

const toPlanBody = (overrides: Record<string, unknown> = {}) => ({
  frequency: "weekly",
  rateBasis: "per_day",
  baseRate: 50_000,
  effectiveFrom: "2027-01-04",
  ...overrides,
});

const TEXT_LIMITS = [
  ["firstName", 255],
  ["lastName", 255],
  ["phone", 32],
  ["username", 64],
] as const;

describe("employeeCreateSchema", () => {
  it.each(TEXT_LIMITS)("limits %s to %i code points after trimming", (field, max) => {
    expect(employeeCreateSchema.safeParse(toCreateBody({ [field]: ` ${"😀".repeat(max)} ` })).success).toBe(true);
    expect(employeeCreateSchema.safeParse(toCreateBody({ [field]: "😀".repeat(max + 1) })).success).toBe(false);
  });

  it("reports the faults in the order the fields are checked", () => {
    const { error } = employeeCreateSchema.safeParse({ firstName: "", lastName: "", phone: 1, username: "", password: 1, roleId: 1, hireDate: 1 });

    expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["firstName", "lastName", "phone", "username", "password", "roleId", "hireDate"]);
  });
});

describe("employeeUpdateSchema", () => {
  it.each(TEXT_LIMITS.filter(([field]) => field !== "username"))("limits %s to %i code points", (field, max) => {
    expect(employeeUpdateSchema.safeParse({ [field]: "😀".repeat(max) }).success).toBe(true);
    expect(employeeUpdateSchema.safeParse({ [field]: "😀".repeat(max + 1) }).success).toBe(false);
  });

  it.each([null, "00000000-0000-4000-a000-000000000001"])("refuses a roleId of %s on roleId", (roleId) => {
    const { error } = employeeUpdateSchema.safeParse({ roleId });

    expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["roleId"]);
  });

  it("reports the faults in the order the fields are checked", () => {
    const { error } = employeeUpdateSchema.safeParse({ firstName: "", lastName: "", phone: 1, roleId: 1, active: 1, hireDate: 1 });

    expect(error?.issues.map(({ path }) => path.join("."))).toEqual(["firstName", "lastName", "phone", "roleId", "active", "hireDate"]);
  });
});

describe("payPlanCreateSchema", () => {
  it.each([
    ["quota", 2_147_483_647],
    ["ptoDaysOverride", 32_767],
  ])("limits %s to %i", (field, max) => {
    expect(payPlanCreateSchema.safeParse(toPlanBody({ [field]: max })).success).toBe(true);
    expect(payPlanCreateSchema.safeParse(toPlanBody({ [field]: max + 1 })).success).toBe(false);
  });
});
