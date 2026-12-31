import { compare, compareSync, getRounds, hash } from "bcryptjs";
import type { Kysely, Selectable } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PASSWORD_COST } from "../../../../constants/auth.ts";
import type { TDatabase } from "../../../../db/createDb.ts";
import { createLoginLimiter } from "../../../../domain/auth/createLoginLimiter.ts";
import { createSession } from "../../../../domain/auth/createSession.ts";
import { findSession } from "../../../../domain/auth/findSession.ts";
import { setPassword } from "../../../../domain/auth/setPassword.ts";
import { attemptLogIn } from "../../support/attemptLogIn.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPasswordHash } from "../../support/readPasswordHash.ts";
import { resetLogins } from "../../support/resetLogins.ts";
import { SEEDED_PASSWORD } from "../../support/seededPassword.ts";
import { setActive } from "../../support/setActive.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";
import { writePasswordHash } from "../../support/writePasswordHash.ts";

vi.mock("bcryptjs", { spy: true });

vi.mock("../../../../domain/auth/runPasswordTask.ts", () => import("../../support/runPasswordTaskInProcess.ts"));

const WRONG = { statusCode: 401, body: { code: "auth.invalid_credentials", message: "Wrong username or password." } };

const INACTIVE = { statusCode: 403, body: { code: "auth.inactive", message: "This account is inactive." } };

let db: Kysely<TDatabase>;
let seededCredentials: Selectable<TDatabase["employee_credentials"]>[];

const countSessions = async () => {
  const sessions = await db.selectFrom("sessions").select("employee_id").execute();

  return sessions.length;
};

const readLoginError = async (username: string) => {
  try {
    await attemptLogIn({ db, username });

    return undefined;
  } catch (error) {
    return error;
  }
};

beforeAll(async () => {
  const seeded = await openSeededDb();
  db = seeded.db;
  seededCredentials = await db.selectFrom("employee_credentials").selectAll().execute();
});

beforeEach(async () => {
  await resetLogins({ db, credentials: seededCredentials });
  vi.mocked(compareSync).mockClear();
});

afterAll(async () => {
  await db.destroy();
});

describe("logIn", () => {
  test("finds the name whatever its capitals and outer spaces", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });

    const token = await attemptLogIn({ db, username: "  OwNeR " });

    const session = await findSession(db, token);
    expect(session?.employeeId).toBe(employeeId);
  });

  test("raises a cheap hash to cost 12 and keeps an earlier session", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const earlier = await db.transaction().execute((trx) => createSession(trx, employeeId));
    const seededHash = await readPasswordHash({ db, employeeId });

    const token = await attemptLogIn({ db, username: "owner" });

    const upgradedHash = await readPasswordHash({ db, employeeId });
    const earlierSession = await findSession(db, earlier);
    const newSession = await findSession(db, token);
    expect(getRounds(seededHash)).toBeLessThan(PASSWORD_COST);
    expect(getRounds(upgradedHash)).toBe(PASSWORD_COST);
    expect(earlierSession?.employeeId).toBe(employeeId);
    expect(newSession?.employeeId).toBe(employeeId);
  });

  test("leaves a hash of cost 12 as it is", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const strongHash = await hash(SEEDED_PASSWORD, PASSWORD_COST);
    await writePasswordHash({ db, employeeId, passwordHash: strongHash });

    await attemptLogIn({ db, username: "owner" });

    const storedHash = await readPasswordHash({ db, employeeId });
    expect(storedHash).toBe(strongHash);
  });

  test("lets two parallel first logins both succeed", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });

    const tokens = await Promise.all([attemptLogIn({ db, username: "owner" }), attemptLogIn({ db, username: "owner" })]);

    const sessions = await Promise.all(tokens.map((token) => findSession(db, token)));
    const storedHash = await readPasswordHash({ db, employeeId });
    expect(sessions.map((session) => session?.employeeId)).toEqual([employeeId, employeeId]);
    expect(getRounds(storedHash)).toBe(PASSWORD_COST);
  });

  test.each([
    { failure: "an unknown name", username: "nobody", password: SEEDED_PASSWORD, arrange: async () => {}, rounds: [PASSWORD_COST] },
    { failure: "a wrong password on a cheap hash", username: "owner", password: "wrong", arrange: async () => {}, rounds: [6, PASSWORD_COST] },
    {
      failure: "a wrong password on a hash of cost 12",
      username: "owner",
      password: "wrong",
      arrange: async (employeeId: string) => {
        const strongHash = await hash(SEEDED_PASSWORD, PASSWORD_COST);
        await writePasswordHash({ db, employeeId, passwordHash: strongHash });
      },
      rounds: [PASSWORD_COST],
    },
    {
      failure: "no credentials row",
      username: "owner",
      password: SEEDED_PASSWORD,
      arrange: async (employeeId: string) => {
        await db.deleteFrom("employee_credentials").where("employee_id", "=", employeeId).execute();
      },
      rounds: [PASSWORD_COST],
    },
    {
      failure: "a hash that is not bcrypt",
      username: "owner",
      password: SEEDED_PASSWORD,
      arrange: (employeeId: string) => writePasswordHash({ db, employeeId, passwordHash: "broken" }),
      rounds: [Number.NaN, PASSWORD_COST],
    },
    {
      failure: "a hash of the right length that bcrypt cannot read",
      username: "owner",
      password: SEEDED_PASSWORD,
      arrange: (employeeId: string) => writePasswordHash({ db, employeeId, passwordHash: "x".repeat(60) }),
      rounds: [Number.NaN, PASSWORD_COST],
    },
    {
      failure: "a wrong password of an inactive employee",
      username: "owner",
      password: "wrong",
      arrange: (employeeId: string) => setActive({ db, employeeId, isActive: false }),
      rounds: [6, PASSWORD_COST],
    },
  ])("answers the same 401 for $failure, after a cost 12 comparison", async ({ username, password, arrange, rounds }) => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    await arrange(employeeId);
    vi.mocked(compareSync).mockClear();

    const login = attemptLogIn({ db, username, password });

    await expect(login).rejects.toMatchObject(WRONG);
    const sessionCount = await countSessions();
    const comparedRounds = vi.mocked(compareSync).mock.calls.map(([, storedHash]) => getRounds(String(storedHash)));
    expect(sessionCount).toBe(0);
    expect(comparedRounds).toEqual(rounds);
  });

  test("answers 403 for the right password of an inactive employee and starts no session", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    await setActive({ db, employeeId, isActive: false });

    const login = attemptLogIn({ db, username: "owner" });

    await expect(login).rejects.toMatchObject(INACTIVE);
    const sessionCount = await countSessions();
    expect(sessionCount).toBe(0);
  });

  test("counts wrong guesses under the trimmed lower-case name", async () => {
    const limiter = createLoginLimiter();

    for (let index = 0; index < 10; index += 1) {
      const guess = attemptLogIn({ db, username: "Owner", password: "wrong", limiter });

      await expect(guess).rejects.toMatchObject(WRONG);
    }

    const refused = attemptLogIn({ db, username: " owner ", limiter });

    await expect(refused).rejects.toMatchObject({ statusCode: 429 });
  });

  test("starts no session for the old password when a password change commits during the login", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const held = await holdTransaction(db);
    await setPassword(held, { employeeId, password: "changed-password" });
    const login = startTracked(() => readLoginError("owner"));

    const isBlocked = await waitForLockWait({ db, isSettled: login.isSettled });
    await held.commit().execute();
    const error = await login.result;

    const sessionCount = await countSessions();
    const storedHash = await readPasswordHash({ db, employeeId });
    const isNewPasswordKept = await compare("changed-password", storedHash);
    expect(isBlocked).toBe(true);
    expect(error).toMatchObject(WRONG);
    expect(sessionCount).toBe(0);
    expect(isNewPasswordKept).toBe(true);
  });

  test("starts no session when a deactivation commits during the login", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const held = await holdTransaction(db);
    await held.updateTable("employees").set({ active: false }).where("id", "=", employeeId).execute();
    const login = startTracked(() => readLoginError("owner"));

    const isBlocked = await waitForLockWait({ db, isSettled: login.isSettled });
    await held.commit().execute();
    const error = await login.result;

    const sessionCount = await countSessions();
    expect(isBlocked).toBe(true);
    expect(error).toMatchObject(INACTIVE);
    expect(sessionCount).toBe(0);
  });
});
