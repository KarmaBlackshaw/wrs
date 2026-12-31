import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../support/builtinRoleIds.ts";
import { countRows } from "../support/countRows.ts";
import { insertRole } from "../support/insertRole.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../support/postRpc.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { resetRolePermissions } from "../support/resetRolePermissions.ts";

const MANAGER_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000011";

const YARD_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000012";

const NO_WORKSPACE = { code: "auth.role_not_held", message: "You don't hold that role." };

const LAST_OWNER = { code: "employee.last_owner", message: "At least one active employee must be able to manage roles." };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cashierId: string;
let ownerCookies: Record<string, string>;
let cashierCookies: Record<string, string>;
let helperCookies: Record<string, string>;

const callAsOwner = (call: TPostRpcCall) => postRpc({ app: seeded.app, cookies: ownerCookies, ...call });

const listRoleOptions = (cookies: Record<string, string>) => postRpc({ app: seeded.app, cookies, fn: "list_role_options" });

const readRolePermissions = async (roleId: string) => {
  const rows = await seeded.db.selectFrom("role_permissions").select("permission").where("role_id", "=", roleId).orderBy("permission").execute();

  return rows.map(({ permission }) => permission);
};

const readOwnerAccess = async () => {
  const { db } = seeded;
  const employee = await db.selectFrom("employees").select(["role_id", "updated_at"]).where("id", "=", ownerId).executeTakeFirstOrThrow();

  const overrides = await db
    .selectFrom("employee_permission_overrides")
    .select(["permission", "effect"])
    .where("employee_id", "=", ownerId)
    .orderBy("permission")
    .execute();

  return { ...employee, overrides };
};

const readManagerRole = async () => {
  const role = await seeded.db.selectFrom("roles").select(["name", "updated_at"]).where("id", "=", MANAGER_ROLE_ID).executeTakeFirstOrThrow();
  const permissions = await readRolePermissions(MANAGER_ROLE_ID);

  return { ...role, permissions };
};

const countRoleRows = async () => {
  const roles = await countRows({ db: seeded.db, query: "select 1 from roles" });
  const rolePermissions = await countRows({ db: seeded.db, query: "select 1 from role_permissions" });

  return { roles, rolePermissions };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  const helperId = await readEmployeeId({ db, username: "helper" });
  await insertRole({ db, id: MANAGER_ROLE_ID, name: "Managers" });
  await insertRole({ db, id: YARD_ROLE_ID, name: "Yard" });
  await resetRolePermissions({ db, roleId: MANAGER_ROLE_ID, permissions: ["staff.view", "staff.roles"] });
  await db.updateTable("employees").set({ role_id: MANAGER_ROLE_ID }).where("id", "=", ownerId).execute();
  await db.updateTable("employees").set({ role_id: YARD_ROLE_ID }).where("id", "=", helperId).execute();
  ownerCookies = await logInCookies({ app, username: "owner" });
  cashierCookies = await logInCookies({ app, username: "cashier" });
  helperCookies = await logInCookies({ app, username: "helper" });
});

afterAll(async () => {
  await seeded.close();
});

describe("a permission change for someone already logged in", () => {
  test("applies a personal grant and its removal on the next call", async () => {
    const rolePermissions = await readRolePermissions(BUILTIN_ROLE_IDS.cashier);

    const setCashierAccess = (permissions: string[]) =>
      callAsOwner({ fn: "set_employee_access", payload: { id: cashierId, body: { roleId: BUILTIN_ROLE_IDS.cashier, permissions } } });

    const before = await listRoleOptions(cashierCookies);
    const grant = await setCashierAccess([...rolePermissions, "staff.view"]);
    const granted = await listRoleOptions(cashierCookies);
    const removal = await setCashierAccess(rolePermissions);
    const removed = await listRoleOptions(cashierCookies);

    expect([grant.statusCode, removal.statusCode]).toEqual([200, 200]);
    expect([before.statusCode, granted.statusCode, removed.statusCode]).toEqual([403, 200, 403]);
    expect(before.json()).toEqual(NO_WORKSPACE);
    expect(removed.json()).toEqual(NO_WORKSPACE);
  });

  test("applies a change of their role on the next call", async () => {
    const setYardPermissions = (permissions: string[]) => callAsOwner({ fn: "update_role", payload: { id: YARD_ROLE_ID, body: { permissions } } });

    const before = await listRoleOptions(helperCookies);
    const grant = await setYardPermissions(["staff.view"]);
    const granted = await listRoleOptions(helperCookies);
    const removal = await setYardPermissions([]);
    const removed = await listRoleOptions(helperCookies);

    expect([grant.statusCode, removal.statusCode]).toEqual([200, 200]);
    expect([before.statusCode, granted.statusCode, removed.statusCode]).toEqual([403, 200, 403]);
    expect(before.json()).toEqual(NO_WORKSPACE);
    expect(removed.json()).toEqual(NO_WORKSPACE);
  });
});

describe("a refused change", () => {
  test("keeps the role, overrides and updated_at when set_employee_access would remove the last admin", async () => {
    const before = await readOwnerAccess();

    const response = await callAsOwner({
      fn: "set_employee_access",
      payload: { id: ownerId, body: { roleId: BUILTIN_ROLE_IDS.washer, permissions: [] } },
    });

    const after = await readOwnerAccess();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(LAST_OWNER);
    expect(before.overrides).toHaveLength(7);
    expect(after).toEqual(before);
  });

  test("keeps the name, permissions and updated_at when update_role would remove the last admin", async () => {
    const before = await readManagerRole();

    const response = await callAsOwner({
      fn: "update_role",
      payload: { id: MANAGER_ROLE_ID, body: { name: "Renamed", permissions: ["staff.view"] } },
    });

    const after = await readManagerRole();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(LAST_OWNER);
    expect(after).toEqual(before);
  });

  test("adds no role and no permissions when create_role repeats a name", async () => {
    const before = await countRoleRows();

    const response = await callAsOwner({ fn: "create_role", payload: { body: { name: "MANAGERS", permissions: ["staff.view"] } } });

    const after = await countRoleRows();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ code: "role.duplicate_name", message: "A role with this name already exists.", details: { field: "name" } });
    expect(after).toEqual(before);
  });
});
