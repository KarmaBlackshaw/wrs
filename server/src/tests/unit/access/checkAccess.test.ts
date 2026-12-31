import type { TPermission } from "@wrs/contract/permission";
import { describe, expect, test } from "vitest";
import { checkAccess, type TAccess } from "../../../access/checkAccess.ts";
import type { TCtx } from "../../../lib/context/makeCtx.ts";

type TCallerOptions = { isActive?: boolean; hasWorkspace?: boolean; held?: readonly TPermission[] };

const EXPIRED = { statusCode: 401, body: { code: "unauthorized", message: "Your session has expired. Log in again." } };
const NOT_HELD = { statusCode: 403, body: { code: "auth.role_not_held", message: "You don't hold that role." } };
const FORBIDDEN = { statusCode: 403, body: { code: "auth.role_forbidden", message: "Your role can't do this." } };

const SIGNED_IN: TAccess = { kind: "signedIn", reason: "test" };
const ACTIVE: TAccess = { kind: "activeEmployee", reason: "test" };
const WORKSPACE: TAccess = { kind: "workspace", reason: "test" };
const ANY_OF: TAccess = { kind: "anyOf", permissions: ["sales.view", "trips.view"] };
const ALL_OF: TAccess = { kind: "allOf", permissions: ["sales.view", "trips.view"] };

const toCaller = ({ isActive = true, hasWorkspace = true, held = [] }: TCallerOptions): Pick<TCtx, "actor" | "workspace" | "can"> => ({
  actor: {
    id: "00000000-0000-4000-8000-000100000001",
    username: "owner",
    firstName: "Demo",
    lastName: "Owner",
    phone: null,
    role: { id: "00000000-0000-4000-a000-000000000001", name: "Owner" },
    permissions: [...held],
    workspaces: hasWorkspace ? ["owner"] : [],
    isActive,
  },
  workspace: hasWorkspace ? "owner" : undefined,
  can: (...permissions) => permissions.some((permission) => held.includes(permission)),
});

describe("checkAccess", () => {
  test("signedIn lets an inactive caller without a workspace through", () => {
    const caller = toCaller({ isActive: false, hasWorkspace: false });

    expect(() => checkAccess(SIGNED_IN, caller)).not.toThrow();
  });

  test.each([ACTIVE, WORKSPACE, ANY_OF, ALL_OF])("$kind refuses an inactive caller before anything else", (access) => {
    const caller = toCaller({ isActive: false, hasWorkspace: false });

    expect(() => checkAccess(access, caller)).toThrow(expect.objectContaining(EXPIRED));
  });

  test("activeEmployee needs neither workspace nor permission", () => {
    expect(() => checkAccess(ACTIVE, toCaller({ hasWorkspace: false }))).not.toThrow();
  });

  test.each([WORKSPACE, ANY_OF, ALL_OF])("$kind refuses a caller without the workspace before the permission", (access) => {
    expect(() => checkAccess(access, toCaller({ hasWorkspace: false }))).toThrow(expect.objectContaining(NOT_HELD));
  });

  test("workspace needs no permission", () => {
    expect(() => checkAccess(WORKSPACE, toCaller({}))).not.toThrow();
  });

  test("anyOf accepts one of its permissions", () => {
    expect(() => checkAccess(ANY_OF, toCaller({ held: ["trips.view"] }))).not.toThrow();
  });

  test("anyOf refuses a caller with none of them", () => {
    expect(() => checkAccess(ANY_OF, toCaller({ held: ["staff.view"] }))).toThrow(expect.objectContaining(FORBIDDEN));
  });

  test("allOf refuses a caller with only some of them", () => {
    expect(() => checkAccess(ALL_OF, toCaller({ held: ["trips.view"] }))).toThrow(expect.objectContaining(FORBIDDEN));
  });

  test("allOf accepts a caller with all of them", () => {
    expect(() => checkAccess(ALL_OF, toCaller({ held: ["sales.view", "trips.view"] }))).not.toThrow();
  });
});
