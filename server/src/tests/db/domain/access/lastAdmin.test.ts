import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdAdminGuard } from "../../support/holdAdminGuard.ts";
import { insertRole } from "../../support/insertRole.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { setActive } from "../../support/setActive.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const OWNER_ADMIN_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001";

const MULTI_ADMIN_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000002";

const LAST_OWNER = { code: "employee.last_owner", message: "At least one active employee must be able to manage roles." };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let multiId: string;
let ownerCookies: Record<string, string>;
let multiCookies: Record<string, string>;

const moveToWasher = (employeeId: string): TPostRpcCall => ({
  fn: "set_employee_access",
  payload: { id: employeeId, body: { roleId: BUILTIN_ROLE_IDS.washer, permissions: [] } },
});

const takeRolesFrom = (roleId: string): TPostRpcCall => ({ fn: "update_role", payload: { id: roleId, body: { permissions: ["staff.view"] } } });

const deactivate = (employeeId: string): TPostRpcCall => ({ fn: "update_employee", payload: { id: employeeId, body: { active: false } } });

const readAdminIds = async () => {
  const { rows } = await sql<{ id: string }>`
    select e.id
    from employees e
    where e.active
      and (
        exists (select 1 from role_permissions rp where rp.role_id = e.role_id and rp.permission = 'staff.roles')
        or exists (select 1 from employee_permission_overrides o where o.employee_id = e.id and o.permission = 'staff.roles' and o.effect = 'grant')
      )
      and not exists (
        select 1 from employee_permission_overrides o
        where o.employee_id = e.id and o.permission in ('staff.roles', 'staff.view') and o.effect = 'remove'
      )
    order by e.id
  `.execute(seeded.db);

  return rows.map(({ id }) => id);
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  multiId = await readEmployeeId({ db, username: "multi" });
  const inactiveId = await readEmployeeId({ db, username: "washer" });
  await setActive({ db, employeeId: inactiveId, isActive: false });
  await db.insertInto("employee_permission_overrides").values({ employee_id: inactiveId, permission: "staff.roles", effect: "grant" }).execute();
  await insertRole({ db, id: OWNER_ADMIN_ROLE_ID, name: "Admin A" });
  await insertRole({ db, id: MULTI_ADMIN_ROLE_ID, name: "Admin B" });
});

beforeEach(async () => {
  const { app, db } = seeded;
  await setActive({ db, employeeId: ownerId, isActive: true });
  await setActive({ db, employeeId: multiId, isActive: true });
  await resetRolePermissions({ db, roleId: OWNER_ADMIN_ROLE_ID, permissions: ["staff.view", "staff.manage", "staff.roles"] });
  await resetRolePermissions({ db, roleId: MULTI_ADMIN_ROLE_ID, permissions: ["staff.view", "staff.manage", "staff.roles"] });
  await db.updateTable("employees").set({ role_id: OWNER_ADMIN_ROLE_ID }).where("id", "=", ownerId).execute();
  await db.updateTable("employees").set({ role_id: MULTI_ADMIN_ROLE_ID }).where("id", "=", multiId).execute();
  await db.deleteFrom("employee_permission_overrides").where("employee_id", "in", [ownerId, multiId]).execute();
  ownerCookies = await logInCookies({ app, username: "owner" });
  multiCookies = await logInCookies({ app, username: "multi" });
});

afterAll(async () => {
  await seeded.close();
});

describe("two admins who each take away the other's staff.roles at the same time", () => {
  test.each([
    { title: "each moves the other to washer", first: () => moveToWasher(multiId), second: () => moveToWasher(ownerId) },
    {
      title: "one moves the other to washer, the other empties the first one's role",
      first: () => moveToWasher(multiId),
      second: () => takeRolesFrom(OWNER_ADMIN_ROLE_ID),
    },
    {
      title: "one empties the other's role, the other moves the first to washer",
      first: () => takeRolesFrom(MULTI_ADMIN_ROLE_ID),
      second: () => moveToWasher(ownerId),
    },
    { title: "each empties the other's role", first: () => takeRolesFrom(MULTI_ADMIN_ROLE_ID), second: () => takeRolesFrom(OWNER_ADMIN_ROLE_ID) },
    { title: "each deactivates the other", first: () => deactivate(multiId), second: () => deactivate(ownerId) },
    { title: "one deactivates the other before being moved to washer", first: () => deactivate(multiId), second: () => moveToWasher(ownerId) },
    { title: "one is moved to washer before deactivating the other", first: () => moveToWasher(multiId), second: () => deactivate(ownerId) },
    {
      title: "one deactivates the other before the first one's role is emptied",
      first: () => deactivate(multiId),
      second: () => takeRolesFrom(OWNER_ADMIN_ROLE_ID),
    },
    {
      title: "one empties the other's role before being deactivated",
      first: () => takeRolesFrom(MULTI_ADMIN_ROLE_ID),
      second: () => deactivate(ownerId),
    },
  ])("leaves one admin when $title", async ({ first, second }) => {
    const { app, db } = seeded;
    const held = await holdAdminGuard(db);
    let hasSettled = false;

    const send = async (call: TPostRpcCall, cookies: Record<string, string>) => {
      const response = await postRpc({ app, cookies, ...call });
      hasSettled = true;

      return response;
    };

    const firstPending = send(first(), ownerCookies);
    const isFirstWaiting = await waitForLockWait({ db, isSettled: () => hasSettled });
    const secondPending = send(second(), multiCookies);
    const areBothWaiting = await waitForLockWait({ db, isSettled: () => hasSettled, waiters: 2 });
    await held.commit().execute();
    const responses = await Promise.all([firstPending, secondPending]);

    const adminIds = await readAdminIds();
    const winnerIds = [ownerId, multiId].filter((_id, index) => responses[index]?.statusCode === 200);
    const refusals = responses.filter(({ statusCode }) => statusCode !== 200);
    expect([isFirstWaiting, areBothWaiting]).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
    expect(refusals.map((refusal) => refusal.json())).toEqual([LAST_OWNER]);
    expect(adminIds).toEqual(winnerIds);
  });
});
