import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readFigures } from "../../support/readFigures.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";

const SUNDAY = 0;
const SATURDAY = 6;
const TWO_WEEKS = { periodStart: "2026-06-01", periodEnd: "2026-06-14" };
const NEW_YEAR = { periodStart: "2026-12-28", periodEnd: "2027-01-10" };
const AFTER_NEW_YEAR = "2027-01-15T04:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const addEmployee = (options: Omit<Parameters<typeof addPayEmployee>[0], "db"> = {}) =>
  addPayEmployee({ db: seeded.db, hireDate: "2025-03-01", ...options, plan: { effectiveFrom: "2025-01-01", restWeekday: SUNDAY, ...options.plan } });

const addAbsence = (employeeId: string, from: string, to: string) => insertAbsence({ db: seeded.db, id: randomUUID(), employeeId, from, to });

const setPto = (value: number, effectiveFrom: string) => insertSetting({ db: seeded.db, key: "pto.daysPerYear", value, effectiveFrom });

const read = async ({
  employeeId,
  periodStart = TWO_WEEKS.periodStart,
  periodEnd = TWO_WEEKS.periodEnd,
  now,
}: Omit<Parameters<typeof readFigures>[0], "db">) => {
  const { leave, workingDays } = await readFigures({ db: seeded.db, employeeId, periodStart, periodEnd, now });

  return { ...leave, workingDays };
};

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("leave in the period is paid, and rest days inside it do not count", async () => {
  const employeeId = await addEmployee();
  await addAbsence(employeeId, "2026-06-06", "2026-06-08");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 2, unpaid: 0, workingDays: 12 });
});

test("leave that starts before and ends after the period counts up to the last day", async () => {
  const employeeId = await addEmployee();
  await addAbsence(employeeId, "2026-05-28", "2026-06-20");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 2, unpaid: 10, workingDays: 12 });
});

test("leave taken earlier in the year lowers what is left", async () => {
  const employeeId = await addEmployee();
  await addAbsence(employeeId, "2026-02-02", "2026-02-05");
  await addAbsence(employeeId, "2026-06-01", "2026-06-02");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 1, unpaid: 1, workingDays: 12 });
});

test("leave that started last year counts from the first of January, and leave of others not at all", async () => {
  const employeeId = await addEmployee();
  const otherId = await addEmployee();
  await addAbsence(employeeId, "2025-12-29", "2026-01-03");
  await addAbsence(employeeId, "2026-06-01", "2026-06-03");
  await addAbsence(otherId, "2026-06-08", "2026-06-10");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 2, unpaid: 1, workingDays: 12 });
});

test("leave after the period in the same year does not count", async () => {
  const employeeId = await addEmployee({ plan: { ptoDaysOverride: 1 } });
  await addAbsence(employeeId, "2026-06-20", "2026-06-24");
  await addAbsence(employeeId, "2026-06-01", "2026-06-01");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 1, unpaid: 0, workingDays: 12 });
});

test("the rest day of each date comes from the plan of that date, and a date without a plan counts", async () => {
  const employeeId = await addEmployee({ plan: { effectiveFrom: "2026-06-03", effectiveTo: "2026-06-07" } });
  await insertPayPlan({ db: seeded.db, employeeId, effectiveFrom: "2026-06-08", restWeekday: SATURDAY });
  await addAbsence(employeeId, "2026-06-13", "2026-06-14");

  const result = await read({ employeeId });

  expect(result).toEqual({ paid: 1, unpaid: 0, workingDays: 12 });
});

test("a period over New Year uses the allowance and the leave of each year", async () => {
  const employeeId = await addEmployee({ plan: { restWeekday: undefined } });
  await addAbsence(employeeId, "2026-03-02", "2026-03-05");
  await addAbsence(employeeId, "2026-12-29", "2027-01-05");
  await setPto(2, "2026-12-31T16:00:00.000Z");

  const result = await read({ employeeId, ...NEW_YEAR, now: AFTER_NEW_YEAR });

  expect(result).toEqual({ paid: 3, unpaid: 5, workingDays: 14 });
});

test("29 February is a working day", async () => {
  const employeeId = await addEmployee({ plan: { restWeekday: undefined } });
  await addAbsence(employeeId, "2028-02-29", "2028-02-29");

  const result = await read({ employeeId, periodStart: "2028-02-28", periodEnd: "2028-03-01", now: "2028-03-05T04:00:00.000Z" });

  expect(result).toEqual({ paid: 1, unpaid: 0, workingDays: 3 });
});

test("somebody hired in the year gets part of the allowance, rounded down", async () => {
  const employeeId = await addEmployee({ hireDate: "2026-07-01", plan: { ptoDaysOverride: 15 } });
  await addAbsence(employeeId, "2026-06-01", "2026-06-10");

  const result = await read({ employeeId });

  expect(result).toMatchObject({ paid: 7, unpaid: 2 });
});

describe("the allowance of a year", () => {
  const addAway = async (plan: Parameters<typeof addPayEmployee>[0]["plan"] = {}) => {
    const employeeId = await addEmployee({ plan });
    await addAbsence(employeeId, "2026-06-01", "2026-06-13");

    return employeeId;
  };

  test.each([
    { name: "0 days in the plan", override: 0, paid: 0 },
    { name: "2 days in the plan", override: 2, paid: 2 },
    { name: "no days in the plan", override: undefined, paid: 5 },
  ])("with $name pays $paid days", async ({ override, paid }) => {
    const employeeId = await addAway({ ptoDaysOverride: override });

    const result = await read({ employeeId });

    expect(result).toMatchObject({ paid, unpaid: 12 - paid });
  });

  test("of the current year is that of the plan and the setting of today", async () => {
    const withPlan = await addAway({ ptoDaysOverride: 2, effectiveTo: "2026-06-30" });
    await insertPayPlan({ db: seeded.db, employeeId: withPlan, effectiveFrom: "2026-07-01", ptoDaysOverride: 4 });
    const withSetting = await addAway();
    await setPto(8, "2026-07-10T00:00:00Z");

    const planResult = await read({ employeeId: withPlan, now: "2026-07-15T04:00:00.000Z" });
    const settingResult = await read({ employeeId: withSetting, now: "2026-07-15T04:00:00.000Z" });

    expect([planResult.paid, settingResult.paid]).toEqual([4, 8]);
  });

  test.each([
    { effectiveFrom: "2026-12-30T16:00:00.000Z", paid: 9 },
    { effectiveFrom: "2026-12-30T16:00:00.001Z", paid: 5 },
  ])("of a past year reads the setting at the start of 31 December, so one set at $effectiveFrom gives $paid", async ({ effectiveFrom, paid }) => {
    const employeeId = await addAway();
    await setPto(9, effectiveFrom);

    const result = await read({ employeeId, now: AFTER_NEW_YEAR });

    expect(result.paid).toBe(paid);
  });

  test("of a past year is that of the plan on its last day", async () => {
    const employeeId = await addAway({ ptoDaysOverride: 3, effectiveTo: "2026-12-31" });
    await insertPayPlan({ db: seeded.db, employeeId, effectiveFrom: "2027-01-01", ptoDaysOverride: 6 });

    const result = await read({ employeeId, now: AFTER_NEW_YEAR });

    expect(result.paid).toBe(3);
  });
});
