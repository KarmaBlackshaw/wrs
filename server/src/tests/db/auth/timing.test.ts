import { getRounds, hash } from "bcryptjs";
import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PASSWORD_COST } from "../../../constants/auth.ts";
import type { TDatabase } from "../../../db/createDb.ts";
import { openSeededApp } from "../support/openSeededApp.ts";
import { postLogin } from "../support/postLogin.ts";
import { readEmployeeId } from "../support/readEmployeeId.ts";
import { readPasswordHash } from "../support/readPasswordHash.ts";
import { SEEDED_PASSWORD } from "../support/seededPassword.ts";
import { setActive } from "../support/setActive.ts";
import { writePasswordHash } from "../support/writePasswordHash.ts";

const SEEDED_COST = 6;

const MAX_SPREAD = 2;

const FAILURES = [
  { username: "nobody", password: SEEDED_PASSWORD },
  { username: "cashier", password: "wrong" },
  { username: "rider1", password: "wrong" },
  { username: "washer", password: SEEDED_PASSWORD },
  { username: "helper", password: "wrong" },
];

const ROUNDS = 3;

const HANG_TIMEOUT_MS = 300_000;

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let db: Kysely<TDatabase>;

const readRounds = async (username: string) => {
  const employeeId = await readEmployeeId({ db, username });
  const passwordHash = await readPasswordHash({ db, employeeId });

  return getRounds(passwordHash);
};

const timeLogin = async (payload: { username: string; password: string }) => {
  const startedAt = performance.now();
  const response = await postLogin({ app: seeded.app, ...payload });
  const elapsed = performance.now() - startedAt;

  return { elapsed, statusCode: response.statusCode, body: response.body };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  db = seeded.db;
  const strongId = await readEmployeeId({ db, username: "rider1" });
  const strongHash = await hash(SEEDED_PASSWORD, PASSWORD_COST);
  await writePasswordHash({ db, employeeId: strongId, passwordHash: strongHash });
  const bareId = await readEmployeeId({ db, username: "washer" });
  await db.deleteFrom("employee_credentials").where("employee_id", "=", bareId).execute();
  const inactiveId = await readEmployeeId({ db, username: "helper" });
  await setActive({ db, employeeId: inactiveId, isActive: false });
});

afterAll(async () => {
  await seeded.close();
});

describe("a refused login", () => {
  test("gives the same answer after a similar time, whether the name exists or not", { timeout: HANG_TIMEOUT_MS }, async () => {
    const cheapRounds = await readRounds("cashier");
    const strongRounds = await readRounds("rider1");
    await timeLogin({ username: "warm-up", password: SEEDED_PASSWORD });
    const timings: number[][] = FAILURES.map(() => []);
    const answers = new Set<string>();

    for (let round = 0; round < ROUNDS; round += 1) {
      for (const [index, failure] of FAILURES.entries()) {
        const { elapsed, statusCode, body } = await timeLogin(failure);
        timings[index]?.push(elapsed);
        answers.add(`${statusCode} ${body}`);
      }
    }

    const fastest = timings.map((group) => Math.min(...group));
    expect([cheapRounds, strongRounds]).toEqual([SEEDED_COST, PASSWORD_COST]);
    expect([...answers]).toEqual(['401 {"code":"auth.invalid_credentials","message":"Wrong username or password."}']);
    expect(Math.max(...fastest) / Math.min(...fastest)).toBeLessThan(MAX_SPREAD);
  });
});
