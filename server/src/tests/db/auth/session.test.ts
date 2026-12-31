import type { Kysely, Selectable } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { SESSION_COOKIE } from "../../../constants/auth.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { endSessions } from "../../../domain/auth/endSessions.ts";
import { setPassword } from "../../../domain/auth/setPassword.ts";
import { ageSessions } from "../support/ageSessions.ts";
import { holdTransaction } from "../support/holdTransaction.ts";
import { logInCookies } from "../support/logInCookies.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { readLastUsed } from "../support/readLastUsed.ts";
import { resetLogins } from "../support/resetLogins.ts";
import { setActive } from "../support/setActive.ts";
import { startTracked } from "../support/startTracked.ts";
import { waitForLockWait } from "../support/waitForLockWait.ts";

const EXPIRED = { code: "unauthorized", message: "Your session has expired. Log in again." };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;
let seededCredentials: Selectable<TDatabase["employee_credentials"]>[];

const post = ({ url, cookies, workspace = "" }: { url: string; cookies: Record<string, string>; workspace?: string }) =>
  seeded.app.inject({ method: "POST", url, payload: {}, cookies, headers: { "x-workspace": workspace } });

const getMe = (cookies: Record<string, string>) => post({ url: "/api/rpc/get_me", cookies });

beforeAll(async () => {
  seeded = await openSeededApp();
  db = seeded.db;
  seededCredentials = await db.selectFrom("employee_credentials").selectAll().execute();
});

beforeEach(async () => {
  await resetLogins({ db, credentials: seededCredentials });
});

afterAll(async () => {
  await seeded.close();
});

describe("how a session ends", () => {
  test("ends at logout, clears the cookie and keeps the other session", async () => {
    const first = await logInCookies({ app: seeded.app, username: "owner" });
    const second = await logInCookies({ app: seeded.app, username: "owner" });

    const logout = await post({ url: "/api/auth/logout", cookies: first });
    const again = await post({ url: "/api/auth/logout", cookies: first });

    const refused = await getMe(first);
    const kept = await getMe(second);
    const cleared = expect.objectContaining({ name: SESSION_COOKIE, value: "", maxAge: 0, path: "/", secure: true });
    expect(logout.statusCode).toBe(204);
    expect(logout.cookies).toEqual([cleared]);
    expect(again.statusCode).toBe(401);
    expect(again.cookies).toEqual([cleared]);
    expect(refused.statusCode).toBe(401);
    expect(refused.json()).toEqual(EXPIRED);
    expect(kept.statusCode).toBe(200);
  });

  test("refuses an employee made inactive on the next call", async () => {
    const employeeId = await readEmployeeId({ db, username: "cashier" });
    const cookies = await logInCookies({ app: seeded.app, username: "cashier" });
    const before = await post({ url: "/api/rpc/get_offline_functions", cookies, workspace: "cashier" });

    await setActive({ db, employeeId, isActive: false });

    const me = await getMe(cookies);
    const offline = await post({ url: "/api/rpc/get_offline_functions", cookies, workspace: "cashier" });
    expect(before.statusCode).toBe(200);
    expect(me.statusCode).toBe(403);
    expect(me.json()).toEqual({ code: "auth.inactive", message: "This account is inactive." });
    expect(offline.statusCode).toBe(401);
    expect(offline.json()).toEqual(EXPIRED);
  });

  test("ends when the password changes", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const cookies = await logInCookies({ app: seeded.app, username: "owner" });

    await db.transaction().execute((trx) => setPassword(trx, { employeeId, password: "changed-password" }));

    const me = await getMe(cookies);
    expect(me.statusCode).toBe(401);
    expect(me.json()).toEqual(EXPIRED);
  });

  test("stays ended when the employee is active again", async () => {
    const employeeId = await readEmployeeId({ db, username: "cashier" });
    const cookies = await logInCookies({ app: seeded.app, username: "cashier" });
    await setActive({ db, employeeId, isActive: false });
    await db.transaction().execute((trx) => endSessions(trx, employeeId));

    await setActive({ db, employeeId, isActive: true });

    const me = await getMe(cookies);
    expect(me.statusCode).toBe(401);
    expect(me.json()).toEqual(EXPIRED);
  });

  test.each([
    { unused: "30 days -1 minute", statusCode: 200 },
    { unused: "30 days 1 minute", statusCode: 401 },
  ])("answers $statusCode for a session unused for $unused", async ({ unused, statusCode }) => {
    const cookies = await logInCookies({ app: seeded.app, username: "owner" });
    await ageSessions({ db, interval: unused });

    const me = await getMe(cookies);

    expect(me.statusCode).toBe(statusCode);
  });

  test("writes last_used_at at most once an hour", async () => {
    const cookies = await logInCookies({ app: seeded.app, username: "owner" });
    await ageSessions({ db, interval: "59 minutes" });
    const early = await readLastUsed(db);
    await getMe(cookies);
    const afterEarly = await readLastUsed(db);
    await ageSessions({ db, interval: "61 minutes" });
    const due = await readLastUsed(db);

    await getMe(cookies);
    const written = await readLastUsed(db);
    await getMe(cookies);
    const afterWritten = await readLastUsed(db);

    expect(afterEarly).toEqual(early);
    expect(written.getTime() - due.getTime()).toBeGreaterThan(60 * 60 * 1_000);
    expect(afterWritten).toEqual(written);
  });

  test("never starts for a login with the old password that overlaps a password change", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const held = await holdTransaction(db);

    await setPassword(held, { employeeId, password: "changed-password" });
    const login = startTracked(async () => postLogin({ app: seeded.app, username: "owner" }));

    const isBlocked = await waitForLockWait({ db, isSettled: login.isSettled });
    await held.commit().execute();
    const response = await login.result;

    const sessions = await db.selectFrom("sessions").select("employee_id").execute();
    expect(isBlocked).toBe(true);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ code: "auth.invalid_credentials", message: "Wrong username or password." });
    expect(response.cookies).toEqual([]);
    expect(sessions).toEqual([]);
  });
});
