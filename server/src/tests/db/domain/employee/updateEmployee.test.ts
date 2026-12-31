import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postLogin } from "../../support/postLogin.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { setActive } from "../../support/setActive.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cashierId: string;
let ownerCookies: Record<string, string>;

const logInCashier = () => postLogin({ app: seeded.app, username: "cashier" });

const changeActive = (isActive: boolean) =>
  postRpc({ app: seeded.app, cookies: ownerCookies, fn: "update_employee", payload: { id: cashierId, body: { active: isActive } } });

const readSessions = () => seeded.db.selectFrom("sessions").select("employee_id").where("employee_id", "=", cashierId).execute();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cashierId = await readEmployeeId({ db, username: "cashier" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  await setActive({ db, employeeId: cashierId, isActive: true });
  await db.deleteFrom("sessions").where("employee_id", "=", cashierId).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("deactivating an employee", () => {
  test("leaves an earlier session dead after the employee is made active again", async () => {
    const { app } = seeded;
    const cookies = await logInCookies({ app, username: "cashier" });
    const before = await postRpc({ app, cookies, fn: "get_me" });

    const deactivated = await changeActive(false);
    const reactivated = await changeActive(true);
    const after = await postRpc({ app, cookies, fn: "get_me" });

    expect([before, deactivated, reactivated].map(({ statusCode }) => statusCode)).toEqual([200, 200, 200]);
    expect(after.statusCode).toBe(401);
  });

  test("leaves no session when it commits before an overlapping login", async () => {
    const { db } = seeded;
    await logInCashier();
    const held = await holdTransaction(db);
    await held.selectFrom("sessions").select("employee_id").where("employee_id", "=", cashierId).forUpdate().execute();

    const deactivation = startTracked(() => changeActive(false));
    const isDeactivationWaiting = await waitForLockWait({ db, isSettled: deactivation.isSettled });
    const login = startTracked(logInCashier);
    const areBothWaiting = await waitForLockWait({ db, isSettled: () => deactivation.isSettled() || login.isSettled(), waiters: 2 });
    await held.commit().execute();
    const [deactivated, loggedIn] = await Promise.all([deactivation.result, login.result]);

    const sessions = await readSessions();
    expect([isDeactivationWaiting, areBothWaiting]).toEqual([true, true]);
    expect([deactivated.statusCode, loggedIn.statusCode]).toEqual([200, 403]);
    expect(sessions).toEqual([]);
  });

  test("leaves no session when an overlapping login commits first", async () => {
    const { db } = seeded;
    const held = await holdTransaction(db);
    await sql`lock table sessions in share mode`.execute(held);

    const login = startTracked(logInCashier);
    const isLoginWaiting = await waitForLockWait({ db, isSettled: login.isSettled });
    const deactivation = startTracked(() => changeActive(false));
    const areBothWaiting = await waitForLockWait({ db, isSettled: () => deactivation.isSettled() || login.isSettled(), waiters: 2 });
    await held.commit().execute();
    const [loggedIn, deactivated] = await Promise.all([login.result, deactivation.result]);

    const sessions = await readSessions();
    expect([isLoginWaiting, areBothWaiting]).toEqual([true, true]);
    expect([loggedIn.statusCode, deactivated.statusCode]).toEqual([204, 200]);
    expect(sessions).toEqual([]);
  });
});
