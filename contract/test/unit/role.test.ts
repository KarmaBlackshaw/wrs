import { describe, expect, it } from "vitest";
import { meSchema } from "../../src/auth.ts";
import { roleBodySchema, roleDetailSchema, roleSummarySchema } from "../../src/role.ts";

const ROLE_ID = "00000000-0000-4000-a000-000000000001";
const USER_ID = "00000000-0000-4000-8000-000100000001";
const NOW = "2026-12-11T08:00:00.000Z";

describe("role and me schemas", () => {
  it("parses valid roleSummary, roleDetail and me payloads", () => {
    expect(
      roleSummarySchema.safeParse({
        id: ROLE_ID,
        name: "Owner",
        isBuiltin: true,
        permissionCount: 28,
        employeeCount: 1,
      }).success
    ).toBe(true);

    expect(
      roleDetailSchema.safeParse({
        id: ROLE_ID,
        name: "Branch lead",
        isBuiltin: false,
        permissions: ["sales.view", "sales.manage"],
        employeeCount: 2,
        createdAt: NOW,
        updatedAt: NOW,
      }).success
    ).toBe(true);

    expect(
      meSchema.safeParse({
        id: USER_ID,
        username: "owner",
        firstName: "Maria",
        lastName: "Santos",
        phone: null,
        role: { id: ROLE_ID, name: "Owner" },
        permissions: ["sales.view", "staff.roles"],
        workspaces: ["owner", "cashier"],
      }).success
    ).toBe(true);
  });

  it("rejects unknown permission codes and role names longer than 60 characters", () => {
    expect(
      roleDetailSchema.safeParse({
        id: ROLE_ID,
        name: "Bad",
        isBuiltin: false,
        permissions: ["sales.unknown"],
        employeeCount: 0,
        createdAt: NOW,
        updatedAt: NOW,
      }).success
    ).toBe(false);

    expect(
      roleBodySchema.safeParse({
        name: "a".repeat(61),
        permissions: ["sales.view"],
      }).success
    ).toBe(false);
  });

  it("counts a role name in code points after trimming", () => {
    const toBody = (name: string) => ({ name, permissions: [] });

    expect(roleBodySchema.parse(toBody(` ${"😀".repeat(60)}\u00a0`)).name).toBe("😀".repeat(60));
    expect(roleBodySchema.safeParse(toBody("😀".repeat(61))).success).toBe(false);
    expect(roleBodySchema.safeParse(toBody("   ")).success).toBe(false);
  });
});
