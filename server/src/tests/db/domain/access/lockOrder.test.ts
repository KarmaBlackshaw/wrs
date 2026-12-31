import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdAdminGuard } from "../../support/holdAdminGuard.ts";
import { insertRole } from "../../support/insertRole.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000031";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let ownerCookies: Record<string, string>;

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  await insertRole({ db, id: ROLE_ID, name: "Yard" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

afterAll(async () => {
  await seeded.close();
});

describe("a call that waits for the admin guard", () => {
  test.each([
    {
      fn: "set_employee_access",
      call: (): TPostRpcCall => ({
        fn: "set_employee_access",
        payload: { id: cashierId, body: { roleId: BUILTIN_ROLE_IDS.cashier, permissions: [] } },
      }),
      lockTarget: () => seeded.db.selectFrom("employees").select("id").where("id", "=", cashierId).forUpdate().noWait().execute(),
    },
    {
      fn: "update_role",
      call: (): TPostRpcCall => ({ fn: "update_role", payload: { id: ROLE_ID, body: { name: "Yard crew" } } }),
      lockTarget: () => seeded.db.selectFrom("roles").select("id").where("id", "=", ROLE_ID).forUpdate().noWait().execute(),
    },
    {
      fn: "update_employee",
      call: (): TPostRpcCall => ({ fn: "update_employee", payload: { id: cashierId, body: { active: false } } }),
      lockTarget: () => seeded.db.selectFrom("employees").select("id").where("id", "=", cashierId).forUpdate().noWait().execute(),
    },
  ])("$fn has not locked its target row yet", async ({ call, lockTarget }) => {
    const { app, db } = seeded;
    const held = await holdAdminGuard(db);
    let hasSettled = false;

    const send = async () => {
      const response = await postRpc({ app, cookies: ownerCookies, ...call() });
      hasSettled = true;

      return response;
    };

    const pending = send();

    try {
      const isWaiting = await waitForLockWait({ db, isSettled: () => hasSettled });
      const lockedRows = await lockTarget();

      expect(isWaiting).toBe(true);
      expect(lockedRows).toHaveLength(1);
    } finally {
      await held.commit().execute();
      await pending;
    }

    const response = await pending;
    expect(response.statusCode).toBe(200);
  });
});
