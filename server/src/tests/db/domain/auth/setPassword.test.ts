import { getRounds } from "bcryptjs";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PASSWORD_COST } from "../../../../constants/auth.ts";
import type { TDatabase } from "../../../../db/createDb.ts";
import { findSession } from "../../../../domain/auth/findSession.ts";
import { setPassword } from "../../../../domain/auth/setPassword.ts";
import { attemptLogIn } from "../../support/attemptLogIn.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPasswordHash } from "../../support/readPasswordHash.ts";

const NEW_PASSWORD = "changed-password";

let db: Kysely<TDatabase>;

const change = (employeeId: string) => db.transaction().execute((trx) => setPassword(trx, { employeeId, password: NEW_PASSWORD }));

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
});
