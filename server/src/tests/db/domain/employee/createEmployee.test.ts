import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import { passwordPool } from "../../../../domain/auth/passwordPool.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertRole } from "../../support/insertRole.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postLogin } from "../../support/postLogin.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetRolePermissions } from "../../support/resetRolePermissions.ts";
import { toEmployeeBody } from "../../support/toEmployeeBody.ts";

const MANAGER_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000041";

const UNKNOWN_ROLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000099";

const NEW_PASSWORD = "first-day-password";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let ownerCookies: Record<string, string>;
let managerCookies: Record<string, string>;

const call = ({ cookies = ownerCookies, ...rpc }: TPostRpcCall & { cookies?: Record<string, string> }) => postRpc({ app: seeded.app, cookies, ...rpc });

const create = (body: ReturnType<typeof toEmployeeBody>, cookies?: Record<string, string>) => call({ fn: "create_employee", payload: { body }, cookies });

const readEmployeeRows = async () => {
  const employees = await seeded.db.selectFrom("employees").select("id").orderBy("id").execute();
  const credentials = await seeded.db.selectFrom("employee_credentials").select("employee_id").orderBy("employee_id").execute();

  return { employees, credentials };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  await insertRole({ db, id: MANAGER_ROLE_ID, name: "Manager" });
  await resetRolePermissions({ db, roleId: MANAGER_ROLE_ID, permissions: ["staff.view", "staff.manage"] });
  await db.updateTable("employees").set({ role_id: MANAGER_ROLE_ID }).where("username", "=", "helper").execute();
  ownerCookies = await logInCookies({ app, username: "owner" });
  managerCookies = await logInCookies({ app, username: "helper" });
});

afterAll(async () => {
  await seeded.close();
});

describe("create_employee", () => {
  test("makes an employee who can log in, and nothing for a username already taken", async () => {
    const created = await create(toEmployeeBody({ username: "newhire", password: NEW_PASSWORD }));
    const login = await postLogin({ app: seeded.app, username: "newhire", password: NEW_PASSWORD });
    const before = await readEmployeeRows();

    const duplicate = await create(toEmployeeBody({ username: "NewHire", password: NEW_PASSWORD }));

    const after = await readEmployeeRows();
    expect([created.statusCode, login.statusCode, duplicate.statusCode]).toEqual([200, 204, 409]);
    expect(duplicate.json()).toMatchObject({ code: "employee.duplicate_username" });
    expect(after).toEqual(before);
  });

  test("hashes nothing for a caller without the permission, a bad body or an unknown role", async () => {
    const run = vi.spyOn(passwordPool, "run");
    onTestFinished(() => run.mockRestore());
    const body = toEmployeeBody({ username: "refused", password: NEW_PASSWORD });

    const forbidden = await create(body, managerCookies);
    const invalid = await create({ ...body, firstName: "" });
    const unknownRole = await create({ ...body, roleId: UNKNOWN_ROLE_ID });
    const callsWhenRefused = run.mock.calls.length;
    const accepted = await create(body);

    expect([forbidden, invalid, unknownRole, accepted].map(({ statusCode }) => statusCode)).toEqual([403, 400, 422, 200]);
    expect(forbidden.json()).toMatchObject({ code: "auth.role_forbidden" });
    expect(callsWhenRefused).toBe(0);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("a password that is still being hashed", () => {
  test.each([
    {
      fn: "create_employee",
      rpc: (): TPostRpcCall => ({ fn: "create_employee", payload: { body: toEmployeeBody({ username: "pending", password: NEW_PASSWORD }) } }),
      lockRows: () => [seeded.db.selectFrom("roles").select("id").where("id", "=", BUILTIN_ROLE_IDS.washer).forUpdate().noWait().execute()],
    },
    {
      fn: "set_employee_password",
      rpc: (): TPostRpcCall => ({ fn: "set_employee_password", payload: { id: cashierId, body: { password: NEW_PASSWORD } } }),
      lockRows: () => [
        seeded.db.selectFrom("roles").select("id").where("id", "=", BUILTIN_ROLE_IDS.cashier).forUpdate().noWait().execute(),
        seeded.db.selectFrom("employees").select("id").where("id", "=", cashierId).forUpdate().noWait().execute(),
        seeded.db.selectFrom("employee_credentials").select("employee_id").where("employee_id", "=", cashierId).forUpdate().noWait().execute(),
      ],
    },
  ])("holds no row lock in $fn", async ({ rpc, lockRows }) => {
    const reached = Promise.withResolvers<void>();
    const hashed = Promise.withResolvers<string>();

    const run = vi.spyOn(passwordPool, "run").mockImplementation(() => {
      reached.resolve();

      return hashed.promise;
    });
    onTestFinished(() => run.mockRestore());

    const pending = call(rpc());

    try {
      await Promise.race([reached.promise, pending]);
      const locked = await Promise.all(lockRows());

      expect(run).toHaveBeenCalledTimes(1);
      expect(locked.map((rows) => rows.length)).toEqual(locked.map(() => 1));
    } finally {
      hashed.resolve("not-a-bcrypt-hash");
      await pending;
    }

    const response = await pending;
    expect(response.statusCode).toBe(200);
  });
});
