import { getRounds } from "bcryptjs";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PASSWORD_COST } from "../../../../constants/auth.ts";
import type { TDatabase } from "../../../../db/createDb.ts";
import { findSession } from "../../../../domain/auth/findSession.ts";
import { setPassword } from "../../../../domain/auth/setPassword.ts";
import { attemptLogIn } from "../../support/attemptLogIn.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPasswordHash } from "../../support/readPasswordHash.ts";
import { SEEDED_PASSWORD } from "../../support/seededPassword.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const NEW_PASSWORD = "changed-password";

const UNKNOWN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000099";

let db: Kysely<TDatabase>;

const change = (employeeId: string | null, password = NEW_PASSWORD) => db.transaction().execute((trx) => setPassword(trx, { employeeId, password }));

const overlapLogin = async ({ username, password }: { username: string; password: string }) => {
  const employeeId = await readEmployeeId({ db, username });
  const held = await holdTransaction(db);
  await held.selectFrom("employee_credentials").select("employee_id").where("employee_id", "=", employeeId).forUpdate().execute();

  const changing = startTracked(() => change(employeeId, password));
  const isChangeWaiting = await waitForLockWait({ db, isSettled: changing.isSettled });
  const login = startTracked(() => attemptLogIn({ db, username }));
  const areBothWaiting = await waitForLockWait({ db, isSettled: () => changing.isSettled() || login.isSettled(), waiters: 2 });
  await held.commit().execute();
  const [changed, loggedIn] = await Promise.allSettled([changing.result, login.result]);

  return { employeeId, waited: [isChangeWaiting, areBothWaiting], changed, loggedIn };
};

beforeAll(async () => {
  const seeded = await openSeededDb();
  db = seeded.db;
});

afterAll(async () => {
  await db.destroy();
});

describe("setPassword", () => {
  test("ends every session of the employee, and no other, and only the new password logs in", async () => {
    const employeeId = await readEmployeeId({ db, username: "owner" });
    const first = await attemptLogIn({ db, username: "owner" });
    const second = await attemptLogIn({ db, username: "owner" });
    const other = await attemptLogIn({ db, username: "cashier" });

    await change(employeeId);

    const firstSession = await findSession(db, first);
    const secondSession = await findSession(db, second);
    const otherSession = await findSession(db, other);
    const storedHash = await readPasswordHash({ db, employeeId });
    const oldLogin = attemptLogIn({ db, username: "owner" });
    await expect(oldLogin).rejects.toMatchObject({ statusCode: 401 });
    const token = await attemptLogIn({ db, username: "owner", password: NEW_PASSWORD });
    const newSession = await findSession(db, token);
    expect(firstSession).toBeUndefined();
    expect(secondSession).toBeUndefined();
    expect(otherSession).toBeDefined();
    expect(getRounds(storedHash)).toBe(PASSWORD_COST);
    expect(newSession?.employeeId).toBe(employeeId);
  });

  test("creates the credentials of an employee who has none", async () => {
    const employeeId = await readEmployeeId({ db, username: "helper" });
    await db.deleteFrom("employee_credentials").where("employee_id", "=", employeeId).execute();

    await change(employeeId);

    const token = await attemptLogIn({ db, username: "helper", password: NEW_PASSWORD });
    const session = await findSession(db, token);
    expect(session?.employeeId).toBe(employeeId);
  });

  test("finishes beside an overlapping login with the old password, which is refused", async () => {
    const { waited, changed, loggedIn } = await overlapLogin({ username: "washer", password: NEW_PASSWORD });

    const token = await attemptLogIn({ db, username: "washer", password: NEW_PASSWORD });
    const session = await findSession(db, token);
    expect(waited).toEqual([true, true]);
    expect(changed.status).toBe("fulfilled");
    expect(loggedIn).toMatchObject({ status: "rejected", reason: { statusCode: 401 } });
    expect(session).toBeDefined();
  });

  test("finishes beside an overlapping login with the new password, which succeeds", async () => {
    const { employeeId, waited, changed, loggedIn } = await overlapLogin({ username: "multi", password: SEEDED_PASSWORD });

    const session = loggedIn.status === "fulfilled" ? await findSession(db, loggedIn.value) : undefined;
    expect(waited).toEqual([true, true]);
    expect(changed.status).toBe("fulfilled");
    expect(session?.employeeId).toBe(employeeId);
  });

  test.each([
    { title: "an unknown id", employeeId: UNKNOWN_ID },
    { title: "a null id", employeeId: null },
  ])("answers 404 for $title and writes no credentials", async ({ employeeId }) => {
    const before = await db.selectFrom("employee_credentials").select("employee_id").orderBy("employee_id").execute();

    const changing = change(employeeId);

    await expect(changing).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Not found." } });
    const after = await db.selectFrom("employee_credentials").select("employee_id").orderBy("employee_id").execute();
    expect(after).toEqual(before);
  });
});
