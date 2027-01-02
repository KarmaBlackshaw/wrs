import { randomUUID } from "node:crypto";
import type { TPayRunCreate, TPayRunDetail } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { addWorkedPayCase } from "../../support/addWorkedPayCase.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { ADD_PAY_ADJUSTMENT_WRITE, PAY_RUN_WRITES, UPDATE_PAY_LINE_DAYS_WRITE } from "../../support/payRunWrites.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { readPayTables } from "../../support/readPayTables.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
const NEXT_WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" };

const NO_LINE = {
  statusCode: 422,
  body: { code: "reference.not_found", message: "The employee has no line in this pay run.", details: { field: "employeeId" } },
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let calls: ReturnType<typeof toPayRunCalls>;

const toLine = (run: TPayRunDetail, employeeId: string) => run.lines.find((line) => line.employeeId === employeeId);

const readStoredLine = (runId: string, employeeId: string) =>
  seeded.db.selectFrom("pay_lines").selectAll().where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

const addBystander = () => addPayEmployee({ db: seeded.db, plan: { baseRate: 1000 } });

const raiseRate = (employeeId: string) => seeded.db.updateTable("pay_plans").set({ base_rate: 9999 }).where("employee_id", "=", employeeId).execute();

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

test("new days, a bonus and a deduction compute the line of that person again, and of nobody else", async () => {
  const { db } = seeded;
  const { employeeId } = await addWorkedPayCase(db);
  const bystanderId = await addBystander();
  const { id } = await calls.create(WEEK);
  await raiseRate(bystanderId);
  const before = await readStoredLine(id, bystanderId);

  const fourDays = await calls.updateDays({ id, employeeId, body: { daysWorked: 4 } });
  const bonus = await calls.addAdjustment(id, { employeeId, amount: 1300, reason: "Bonus" });
  const deduction = await calls.addAdjustment(id, { employeeId, amount: -600, reason: "Broken cap" });

  const adjustments = await db
    .selectFrom("pay_line_adjustments")
    .select(["run_id", "employee_id", "amount", "reason", "created_by", "created_at"])
    .orderBy("amount")
    .execute();
  const after = await readStoredLine(id, bystanderId);
  const added = { run_id: id, employee_id: employeeId, created_by: ownerId, created_at: new Date(NOW) };

  expect(toLine(fourDays, employeeId)).toMatchObject({
    daysWorked: 4,
    daysWorkedOverride: 4,
    base: 40_028,
    gross: 40_028,
    deductionsTotal: 5700,
    carriedOver: 0,
    net: 34_328,
  });

  expect(toLine(bonus, employeeId)).toMatchObject({ daysWorked: 4, adjustmentsTotal: 1300, gross: 41_328, deductionsTotal: 5700, net: 35_628 });
  expect(toLine(deduction, employeeId)).toMatchObject({ daysWorked: 4, adjustmentsTotal: 700, gross: 40_728, deductionsTotal: 5700, net: 35_028 });

  expect(adjustments).toEqual([
    { ...added, amount: -600, reason: "Broken cap" },
    { ...added, amount: 1300, reason: "Bonus" },
  ]);

  expect(after).toEqual(before);
});

test("days changed by hand stay when the run is computed again, and 0 days is a change like any other", async () => {
  const { db } = seeded;
  const { employeeId } = await addWorkedPayCase(db);
  const bystanderId = await addBystander();
  const { id } = await calls.create(WEEK);
  await calls.updateDays({ id, employeeId, body: { daysWorked: 4 } });

  const kept = await calls.recompute(id);

  await raiseRate(bystanderId);
  const before = await readStoredLine(id, bystanderId);
  const none = await calls.updateDays({ id, employeeId, body: { daysWorked: 0 } });
  const after = await readStoredLine(id, bystanderId);
  const noneAgain = await calls.recompute(id);
  const stored = await readStoredLine(id, employeeId);
  const empty = { daysWorked: 0, daysWorkedOverride: 0, base: 0, gross: 0, deductionsTotal: 0, carriedOver: 5700, net: 0 };

  expect(toLine(kept, employeeId)).toMatchObject({ daysWorked: 4, daysWorkedOverride: 4, net: 34_328 });
  expect(toLine(none, employeeId)).toMatchObject(empty);
  expect(toLine(noneAgain, employeeId)).toMatchObject(empty);
  expect(stored).toMatchObject({ days_worked: 0, days_worked_override: 0 });
  expect(after).toEqual(before);
});

test("the room is rounded down, a net below 0 can be finalized, and only the debts are carried over", async () => {
  const { db } = seeded;
  const { employeeId } = await addWorkedPayCase(db);
  const { id } = await calls.create(WEEK);

  const oneDay = await calls.updateDays({ id, employeeId, body: { daysWorked: 1 } });

  await calls.updateDays({ id, employeeId, body: { daysWorked: 6 } });
  const below = await calls.addAdjustment(id, { employeeId, amount: -65_000, reason: "Damage" });
  await calls.finalize(id);
  const next = await calls.create(NEXT_WEEK);

  expect(toLine(oneDay, employeeId)).toMatchObject({
    gross: 10_007,
    deductions: [{ amount: 1900 }, { amount: 1802 }, { amount: 0 }],
    deductionsTotal: 3702,
    carriedOver: 1998,
    net: 6305,
  });

  expect(toLine(below, employeeId)).toMatchObject({ daysWorked: 6, gross: -4958, deductionsTotal: 0, carriedOver: 5700, net: -4958 });
  expect(toLine(next, employeeId)?.deductions).toEqual([{ kind: "carry_over", amount: 5700, refId: null, note: "From previous run" }]);
  expect(toLine(next, employeeId)).toMatchObject({ net: 54_342 });
});

test("an adjustment of 0 is listed, and more days than the period has are accepted", async () => {
  const { db } = seeded;
  const { employeeId } = await addWorkedPayCase(db);
  const { id } = await calls.create(WEEK);

  const zero = await calls.addAdjustment(id, { employeeId, amount: 0, reason: "Note only" });
  const many = await calls.updateDays({ id, employeeId, body: { daysWorked: 90 } });

  expect(toLine(zero, employeeId)).toMatchObject({ adjustments: [{ amount: 0, reason: "Note only" }], adjustmentsTotal: 0, net: 54_342 });
  expect(toLine(many, employeeId)).toMatchObject({ daysWorked: 90, base: 900_630, gross: 900_630, deductionsTotal: 5700, net: 894_930 });
});

test("a gross above the highest stored number is added up, as long as the net fits", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { rateBasis: "per_period", baseRate: 2_000_000_000, deductionCapPct: 50 } });
  await insertShortage({ db, employeeId, cash: 900_000_000 });
  const { id } = await calls.create(WEEK);

  const run = await calls.addAdjustment(id, { employeeId, amount: 500_000_000, reason: "Bonus" });

  expect(toLine(run, employeeId)).toMatchObject({ gross: 2_500_000_000, deductionsTotal: 900_000_000, net: 1_600_000_000 });
});

test.each([ADD_PAY_ADJUSTMENT_WRITE, UPDATE_PAY_LINE_DAYS_WRITE])(
  "$fn refuses somebody who has a line only in another run, and an unknown employee",
  async ({ send }) => {
    const { db } = seeded;
    const payCase = await addWorkedPayCase(db);
    const monthlyId = await addPayEmployee({ db, plan: { frequency: "monthly", rateBasis: "per_period", baseRate: 9000 } });
    const { id } = await calls.create(WEEK);
    await calls.create({ frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
    const before = await readPayTables(db);

    await expect(send({ ...payCase, calls, id, employeeId: monthlyId })).rejects.toMatchObject(NO_LINE);
    await expect(send({ ...payCase, calls, id, employeeId: randomUUID() })).rejects.toMatchObject(NO_LINE);

    const after = await readPayTables(db);
    expect(after).toEqual(before);
  }
);

test.each([ADD_PAY_ADJUSTMENT_WRITE, UPDATE_PAY_LINE_DAYS_WRITE])("$fn takes an employee id in capitals", async ({ send, net }) => {
  const payCase = await addWorkedPayCase(seeded.db);
  const { id } = await calls.create(WEEK);

  const run = await send({ ...payCase, calls, id, employeeId: payCase.employeeId.toUpperCase() });

  expect(toLine(run, payCase.employeeId)).toMatchObject({ net });
});

test.each(PAY_RUN_WRITES)("$fn changes nothing when the person no longer has a plan on the last day", async ({ send }) => {
  const { db } = seeded;
  const payCase = await addWorkedPayCase(db);
  const { id } = await calls.create(WEEK);
  await db.updateTable("pay_plans").set({ effective_to: "2026-06-06" }).where("employee_id", "=", payCase.employeeId).execute();
  const before = await readPayTables(db);

  await expect(send({ ...payCase, calls, id })).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "The employee has no pay plan for this period." },
  });

  const after = await readPayTables(db);
  expect(after).toEqual(before);
});
