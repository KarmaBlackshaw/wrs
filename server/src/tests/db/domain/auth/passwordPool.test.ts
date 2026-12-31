import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { passwordPool } from "../../../../domain/auth/passwordPool.ts";
import { setPassword } from "../../../../domain/auth/setPassword.ts";
import { attemptLogIn } from "../../support/attemptLogIn.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

let db: Kysely<TDatabase>;

const spyOnPool = () => {
  const run = vi.spyOn(passwordPool, "run");
  onTestFinished(() => run.mockRestore());

  return () => run.mock.calls.map(([, options]) => options?.name);
};

beforeAll(async () => {
  const seeded = await openSeededDb();
  db = seeded.db;
});

afterAll(async () => {
  await db.destroy();
});

describe("password work outside the main thread", () => {
  test("checks and upgrades a cheap hash in the pool", async () => {
    const readTasks = spyOnPool();

    await attemptLogIn({ db, username: "owner" });

    expect(readTasks()).toEqual(["checkPasswordTask", "hashPasswordTask"]);
  });

  test("hashes a new password in the pool", async () => {
    const employeeId = await readEmployeeId({ db, username: "cashier" });
    const readTasks = spyOnPool();

    await db.transaction().execute((trx) => setPassword(trx, { employeeId, password: "changed-password" }));

    expect(readTasks()).toEqual(["hashPasswordTask"]);
  });
});
