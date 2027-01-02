import { randomUUID } from "node:crypto";
import type { TPayRunCreate, TPayRunDetail } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { addTwoDraftPayCase } from "../../support/addTwoDraftPayCase.ts";
import { addWorkedPayCase } from "../../support/addWorkedPayCase.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPayTables } from "../../support/readPayTables.ts";
import { readShortageMarks } from "../../support/readShortageMarks.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const LATER = "2026-06-16T05:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
const NEXT_WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" };
const SETTLES = ["exclude", "dismiss"] as const;
const OPEN = { excludedRunId: null, exclusionReason: null, dismissedAt: null, dismissReason: null, dismissedById: null, deductedRunId: null };
const NOT_IN_RUN = { statusCode: 409, body: { code: "shortage.not_in_run", message: "This shortage is not a deduction in this pay run." } };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let calls: ReturnType<typeof toPayRunCalls>;

const toLine = (run: TPayRunDetail, employeeId: string) => run.lines.find((line) => line.employeeId === employeeId);

const toRefIds = (run: TPayRunDetail, employeeId: string) => toLine(run, employeeId)?.deductions.map(({ refId }) => refId);

const readStoredLine = (runId: string, employeeId: string) =>
  seeded.db.selectFrom("pay_lines").selectAll().where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

const readMarks = (shortageId: string) => readShortageMarks(seeded.db, shortageId);

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  calls = toPayRunCalls({ db: seeded.db, actorId: ownerId, now: NOW });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("an excluded shortage leaves this run only, and the next run deducts it", async () => {
  const { db } = seeded;
  const { employeeId, advanceId, firstShortageId, secondShortageId } = await addWorkedPayCase(db);
  const bystanderId = await addPayEmployee({ db, plan: { baseRate: 1000 } });
  const { id } = await calls.create(WEEK);
  await db.updateTable("pay_plans").set({ base_rate: 9999 }).where("employee_id", "=", bystanderId).execute();
  const before = await readStoredLine(id, bystanderId);

  const run = await calls.exclude({ id, shortageId: firstShortageId, body: { reason: "Wait a week" } });

  const excluded = await readMarks(firstShortageId);
  const other = await readMarks(secondShortageId);
  const after = await readStoredLine(id, bystanderId);
  await calls.finalize(id);
  const finalized = await readMarks(firstShortageId);
  const next = await calls.create(NEXT_WEEK);

  expect(toLine(run, employeeId)).toMatchObject({ deductionsTotal: 2600, carriedOver: 0, net: 57_442 });
  expect(toRefIds(run, employeeId)).toEqual([advanceId, secondShortageId]);
  expect(excluded).toEqual({ ...OPEN, excludedRunId: id, exclusionReason: "Wait a week" });
  expect(other).toEqual(OPEN);
  expect(after).toEqual(before);
  expect(finalized.deductedRunId).toBeNull();
  expect(toLine(next, employeeId)).toMatchObject({ deductions: [{ kind: "shortage", amount: 3100, refId: firstShortageId }], net: 56_942 });
});

test("a dismissed shortage leaves this run and every later one", async () => {
  const { db } = seeded;
  const { employeeId, advanceId, firstShortageId, secondShortageId } = await addWorkedPayCase(db);
  const bystanderId = await addPayEmployee({ db, plan: { baseRate: 1000 } });
  const { id } = await calls.create(WEEK);
  await db.updateTable("pay_plans").set({ base_rate: 9999 }).where("employee_id", "=", bystanderId).execute();
  const before = await readStoredLine(id, bystanderId);

  const run = await calls.dismiss({ id, shortageId: secondShortageId, body: { reason: "Counted twice" } });

  const dismissed = await readMarks(secondShortageId);
  const other = await readMarks(firstShortageId);
  const after = await readStoredLine(id, bystanderId);
  await calls.finalize(id);
  const next = await calls.create(NEXT_WEEK);

  expect(toLine(run, employeeId)).toMatchObject({ deductionsTotal: 5000, carriedOver: 0, net: 55_042 });
  expect(toRefIds(run, employeeId)).toEqual([advanceId, firstShortageId]);
  expect(dismissed).toEqual({ ...OPEN, dismissedAt: new Date(NOW), dismissReason: "Counted twice", dismissedById: ownerId });
  expect(other).toEqual(OPEN);
  expect(after).toEqual(before);
  expect(toLine(next, employeeId)).toMatchObject({ deductions: [], net: 60_042 });
});

describe.each(SETTLES)("%s", (settle) => {
  const send = (id: string, shortageId: string) => calls[settle]({ id, shortageId, body: { reason: "Why" } });

  test.each<{ name: string; toShortageId: (payCase: Awaited<ReturnType<typeof addTwoDraftPayCase>>) => Promise<string> }>([
    { name: "an unknown id", toShortageId: async () => randomUUID() },
    {
      name: "a shortage of somebody with no line",
      toShortageId: async () => {
        const employeeId = randomUUID();
        await insertEmployee({ db: seeded.db, id: employeeId, roleId: BUILTIN_ROLE_IDS.cashier });

        return insertShortage({ db: seeded.db, employeeId, cash: 50 });
      },
    },
    {
      name: "a shortage that only another draft holds",
      toShortageId: async ({ employeeId, monthlyId }) => {
        const shortageId = await insertShortage({ db: seeded.db, employeeId, cash: 50 });
        await calls.recompute(monthlyId);

        return shortageId;
      },
    },
    {
      name: "a shortage dismissed in this run",
      toShortageId: async ({ weeklyId, firstShortageId }) => {
        await calls.dismiss({ id: weeklyId, shortageId: firstShortageId, body: { reason: "Before" } });

        return firstShortageId;
      },
    },
    {
      name: "a shortage excluded from this run",
      toShortageId: async ({ weeklyId, firstShortageId }) => {
        await calls.exclude({ id: weeklyId, shortageId: firstShortageId, body: { reason: "Before" } });

        return firstShortageId;
      },
    },
    {
      name: "the id of the advance, also when a shortage has the same id",
      toShortageId: ({ employeeId, advanceId }) => insertShortage({ db: seeded.db, id: advanceId, employeeId, cash: 50 }),
    },
    {
      name: "a shortage that is deducted and not in the run",
      toShortageId: ({ employeeId, monthlyId }) => insertShortage({ db: seeded.db, employeeId, cash: 50, deductedRunId: monthlyId }),
    },
  ])("is refused as not in the run for $name", async ({ toShortageId }) => {
    const { db } = seeded;
    const payCase = await addTwoDraftPayCase({ db, calls });
    const shortageId = await toShortageId(payCase);
    const before = await readPayTables(db);

    await expect(send(payCase.weeklyId, shortageId)).rejects.toMatchObject(NOT_IN_RUN);

    const after = await readPayTables(db);
    expect(after).toEqual(before);
  });

  test("is refused for a shortage of this line that another run has deducted", async () => {
    const { db } = seeded;
    const { firstShortageId, weeklyId, monthlyId } = await addTwoDraftPayCase({ db, calls });
    await db.updateTable("shortages").set({ deducted_run_id: monthlyId }).where("id", "=", firstShortageId).execute();
    const before = await readPayTables(db);

    await expect(send(weeklyId, firstShortageId)).rejects.toMatchObject({
      statusCode: 409,
      body: { code: "shortage.already_deducted", message: "This shortage was already deducted." },
    });

    const after = await readPayTables(db);
    expect(after).toEqual(before);
  });

  test("takes a shortage of which nothing is deducted, with the id in capitals", async () => {
    const { employeeId, advanceId, firstShortageId, secondShortageId } = await addWorkedPayCase(seeded.db);
    const { id } = await calls.create(WEEK);
    await calls.updateDays({ id, employeeId, body: { daysWorked: 1 } });

    const run = await send(id, secondShortageId.toUpperCase());

    const marks = await readMarks(secondShortageId);
    expect(toRefIds(run, employeeId)).toEqual([advanceId, firstShortageId]);
    expect(marks).not.toEqual(OPEN);
  });

  test("needs a recompute for a shortage made after the line was computed", async () => {
    const { db } = seeded;
    const { employeeId, advanceId, firstShortageId, secondShortageId } = await addWorkedPayCase(db);
    const { id } = await calls.create(WEEK);
    const lateId = await insertShortage({ db, employeeId, cash: 50, createdAt: "2026-06-04T04:00:00Z" });

    await expect(send(id, lateId)).rejects.toMatchObject(NOT_IN_RUN);

    await calls.recompute(id);
    const run = await send(id, lateId);

    expect(toRefIds(run, employeeId)).toEqual([advanceId, firstShortageId, secondShortageId]);
  });
});

test("a shortage keeps one excluded run, so an exclusion in a second draft lets the first deduct it again", async () => {
  const { employeeId, advanceId, firstShortageId, secondShortageId, weeklyId, monthlyId } = await addTwoDraftPayCase({ db: seeded.db, calls });
  await calls.exclude({ id: weeklyId, shortageId: firstShortageId, body: { reason: "Week" } });

  const monthly = await calls.exclude({ id: monthlyId, shortageId: firstShortageId, body: { reason: "Month" } });

  const marks = await readMarks(firstShortageId);
  const weekly = await calls.recompute(weeklyId);
  expect(toRefIds(monthly, employeeId)).toEqual([advanceId, secondShortageId]);
  expect(marks).toEqual({ ...OPEN, excludedRunId: monthlyId, exclusionReason: "Month" });
  expect(toRefIds(weekly, employeeId)).toEqual([advanceId, firstShortageId, secondShortageId]);
});

test("a dismissed shortage stays in the line of another draft, where a second dismissal replaces who, when and why", async () => {
  const { db } = seeded;
  const { employeeId, firstShortageId, weeklyId, monthlyId } = await addTwoDraftPayCase({ db, calls });
  const managerId = randomUUID();
  await insertEmployee({ db, id: managerId, roleId: BUILTIN_ROLE_IDS.owner });
  const managerCalls = toPayRunCalls({ db, actorId: managerId, now: LATER });
  const before = await readStoredLine(monthlyId, employeeId);
  await calls.dismiss({ id: weeklyId, shortageId: firstShortageId, body: { reason: "First" } });
  const after = await readStoredLine(monthlyId, employeeId);

  await managerCalls.dismiss({ id: monthlyId, shortageId: firstShortageId, body: { reason: "Second" } });

  const marks = await readMarks(firstShortageId);
  expect(after).toEqual(before);
  expect(marks).toEqual({ ...OPEN, dismissedAt: new Date(LATER), dismissReason: "Second", dismissedById: managerId });
});

test.each([
  { first: "dismiss", second: "exclude" },
  { first: "exclude", second: "dismiss" },
] as const)("$second in a second draft keeps what $first wrote in the first one", async ({ first, second }) => {
  const { firstShortageId, weeklyId, monthlyId } = await addTwoDraftPayCase({ db: seeded.db, calls });
  await calls[first]({ id: weeklyId, shortageId: firstShortageId, body: { reason: first } });

  await calls[second]({ id: monthlyId, shortageId: firstShortageId, body: { reason: second } });

  const marks = await readMarks(firstShortageId);

  expect(marks).toEqual({
    ...OPEN,
    excludedRunId: first === "exclude" ? weeklyId : monthlyId,
    exclusionReason: "exclude",
    dismissedAt: new Date(NOW),
    dismissReason: "dismiss",
    dismissedById: ownerId,
  });
});
