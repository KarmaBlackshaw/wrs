import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { readPtoBalance } from "../../../../domain/employee/readPtoBalance.ts";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertPayPlan, type TInsertPayPlanOptions } from "../../support/insertPayPlan.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runHandler } from "../../support/runHandler.ts";

const HIRE_DATE = "2025-03-01";
const NOW = "2026-06-15T04:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const addEmployee = (plan: Omit<TInsertPayPlanOptions, "db" | "employeeId"> = {}) =>
  addPayEmployee({ db: seeded.db, hireDate: HIRE_DATE, plan: { effectiveFrom: "2025-01-01", restWeekday: 0, ...plan } });

const addAbsence = (employeeId: string, from: string, to: string) => insertAbsence({ db: seeded.db, id: randomUUID(), employeeId, from, to });

const read = (employeeId: string, now = NOW) =>
  runHandler({
    db: seeded.db,
    actorId: ownerId,
    now: new Date(now),
    run: (ctx) => readPtoBalance(ctx, { id: employeeId, hireDate: HIRE_DATE }),
  });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("counts the working days of leave of the whole year, cut at its first and last day", async () => {
  const employeeId = await addEmployee({ ptoDaysOverride: 20 });
  const otherId = await addEmployee();
  await addAbsence(employeeId, "2025-12-29", "2026-01-03");
  await addAbsence(employeeId, "2026-06-06", "2026-06-08");
  await addAbsence(employeeId, "2026-12-30", "2027-01-05");
  await addAbsence(otherId, "2026-03-02", "2026-03-04");

  const balance = await read(employeeId);

  expect(balance).toEqual({ year: 2026, allowance: 20, used: 7, remaining: 13 });
});

test("is never below 0", async () => {
  const employeeId = await addEmployee();
  await addAbsence(employeeId, "2026-06-01", "2026-06-06");

  const balance = await read(employeeId);

  expect(balance).toEqual({ year: 2026, allowance: 5, used: 6, remaining: 0 });
});

test("is that of the year at the station", async () => {
  const employeeId = await addEmployee();

  const balance = await read(employeeId, "2026-12-31T16:00:00.000Z");

  expect(balance.year).toBe(2027);
});

describe("the allowance", () => {
  test.each([
    { name: "the days in the plan", override: 12, allowance: 12 },
    { name: "0 days in the plan", override: 0, allowance: 0 },
    { name: "no days in the plan", override: undefined, allowance: 5 },
  ])("follows $name", async ({ override, allowance }) => {
    const employeeId = await addEmployee({ ptoDaysOverride: override });

    const balance = await read(employeeId);

    expect(balance.allowance).toBe(allowance);
  });

  test("ignores the days of a plan that has ended, and takes the plan of today over a later one", async () => {
    const ended = await addEmployee({ ptoDaysOverride: 3, effectiveTo: "2026-05-31" });
    const current = await addEmployee({ ptoDaysOverride: 4, effectiveTo: "2026-06-30" });
    await insertPayPlan({ db: seeded.db, employeeId: current, effectiveFrom: "2026-07-01", ptoDaysOverride: 8 });

    const endedBalance = await read(ended);
    const currentBalance = await read(current);

    expect([endedBalance.allowance, currentBalance.allowance]).toEqual([5, 4]);
  });

  test.each([
    { now: "2026-12-30T04:00:00.000Z", effectiveFrom: "2026-12-30T03:00:00.000Z", allowance: 9 },
    { now: "2026-12-31T04:00:00.000Z", effectiveFrom: "2026-12-30T16:00:00.000Z", allowance: 9 },
    { now: "2026-12-31T04:00:00.000Z", effectiveFrom: "2026-12-30T16:00:00.001Z", allowance: 5 },
    { now: "2026-12-30T18:00:00.000Z", effectiveFrom: "2026-12-30T17:00:00.000Z", allowance: 5 },
  ])("at $now reads the setting of the moment, and on 31 December that of its start ($effectiveFrom)", async ({ now, effectiveFrom, allowance }) => {
    await insertSetting({ db: seeded.db, key: "pto.daysPerYear", value: 9, effectiveFrom });
    const employeeId = await addEmployee();

    const balance = await read(employeeId, now);

    expect(balance.allowance).toBe(allowance);
  });

  test.each([
    { now: "2026-06-30T15:59:59.999Z", allowance: 4 },
    { now: "2026-06-30T16:00:00.000Z", allowance: 8 },
  ])("takes the plan of the day at the station, so at $now it is $allowance", async ({ now, allowance }) => {
    const employeeId = await addEmployee({ ptoDaysOverride: 4, effectiveTo: "2026-06-30" });
    await insertPayPlan({ db: seeded.db, employeeId, effectiveFrom: "2026-07-01", ptoDaysOverride: 8 });

    const balance = await read(employeeId, now);

    expect(balance.allowance).toBe(allowance);
  });

  test("does not take a setting that starts later in the year", async () => {
    await insertSetting({ db: seeded.db, key: "pto.daysPerYear", value: 9, effectiveFrom: "2026-09-01T00:00:00.000Z" });
    const employeeId = await addEmployee();

    const balance = await read(employeeId);

    expect(balance.allowance).toBe(5);
  });

  test("needs the setting only when the plan has no days", async () => {
    const withDays = await addEmployee({ ptoDaysOverride: 2 });
    const without = await addEmployee();
    await seeded.db.deleteFrom("settings").where("key", "=", "pto.daysPerYear").execute();

    const balance = await read(withDays);

    expect(balance.allowance).toBe(2);
    await expect(read(without)).rejects.toMatchObject({ body: { code: "setting.not_set", details: { key: "pto.daysPerYear" } } });
  });
});
