import { randomUUID } from "node:crypto";
import type { TPayRunCreate } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { addRiderPayCase } from "../../support/addRiderPayCase.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayAdjustment } from "../../support/insertPayAdjustment.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { setActive } from "../../support/setActive.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let calls: ReturnType<typeof toPayRunCalls>;

const readStoredLines = () => seeded.db.selectFrom("pay_lines").selectAll().orderBy("run_id").orderBy("employee_id").execute();

const readStoredLine = (runId: string, employeeId: string) =>
  seeded.db.selectFrom("pay_lines").selectAll().where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

beforeAll(async () => {
  seeded = await openSeededDb();
  const actorId = await readEmployeeId({ db: seeded.db, username: "owner" });
  calls = toPayRunCalls({ db: seeded.db, actorId, now: NOW });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("an adjustment added to a draft changes the gross, the room and the net", async () => {
  const { db } = seeded;
  const { riderId } = await addRiderPayCase(db);
  const { id } = await calls.create(WEEK);
  await insertPayAdjustment({ db, runId: id, employeeId: riderId, amount: -2700 });

  const run = await calls.recompute(id);

  expect(run.lines).toMatchObject([{ adjustmentsTotal: -2700, gross: 200_804, deductionsTotal: 26_000, net: 174_804 }]);
  expect(run.lines[0]?.adjustments).toMatchObject([{ amount: -2700, reason: "Bonus" }]);
});

test("the days changed by hand are kept, and every other column is computed again", async () => {
  const { db } = seeded;
  const { riderId, deductions } = await addRiderPayCase(db);
  const { id } = await calls.create(WEEK);
  await insertPayAdjustment({ db, runId: id, employeeId: riderId, amount: -2700 });

  await db
    .updateTable("pay_lines")
    .set({
      days_worked: 99,
      days_worked_override: 5,
      delivered: 98,
      base: 97,
      incentive: 96,
      adjustments: 95,
      deductions: "[]",
      credit_held: 94,
      credit_recovered: 93,
      paid_leave_days: 92,
      unpaid_leave_days: 91,
      carried_over: 90,
      net: 89,
    })
    .where("run_id", "=", id)
    .execute();

  await calls.recompute(id);

  const stored = await readStoredLine(id, riderId);

  expect(stored).toEqual({
    run_id: id,
    employee_id: riderId,
    days_worked: 5,
    days_worked_override: 5,
    delivered: 10,
    base: 300_006,
    incentive: 3500,
    adjustments: -2700,
    deductions,
    credit_held: 8500,
    credit_recovered: 1500,
    paid_leave_days: 1,
    unpaid_leave_days: 0,
    carried_over: 0,
    net: 274_806,
  });
});

test("a shortage excluded from the run stays out, and one excluded from another run comes in", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  const excludedId = await insertShortage({ db, employeeId, cash: 300 });
  const { id } = await calls.create(WEEK);
  const other = await calls.create({ ...WEEK, frequency: "monthly" });
  await db.updateTable("shortages").set({ excluded_run_id: id }).where("id", "=", excludedId).execute();
  const elsewhereId = await insertShortage({ db, employeeId, cash: 400, excludedRunId: other.id });

  const run = await calls.recompute(id);

  expect(run.lines[0]?.deductions).toMatchObject([{ refId: elsewhereId, amount: 400 }]);
});

test("somebody who can no longer be picked keeps the line, and a new employee gets one", async () => {
  const { db } = seeded;
  const leaver = await addPayEmployee({ db, lastName: "Abad", plan: { baseRate: 100 } });
  const { id } = await calls.create(WEEK);
  await setActive({ db, employeeId: leaver, isActive: false });
  await db.updateTable("pay_plans").set({ base_rate: 300, frequency: "monthly" }).where("employee_id", "=", leaver).execute();
  const newcomer = await addPayEmployee({ db, lastName: "Zamora", plan: { baseRate: 200 } });

  const run = await calls.recompute(id);

  expect(run.lines).toMatchObject([
    { employeeId: leaver, base: 2100 },
    { employeeId: newcomer, base: 1400 },
  ]);
});

test("an employee with a line and no plan on the last day stops the whole recompute", async () => {
  const { db } = seeded;
  const stays = await addPayEmployee({ db });
  const leaver = await addPayEmployee({ db });
  const { id } = await calls.create(WEEK);
  await db.updateTable("pay_plans").set({ effective_to: "2026-06-06" }).where("employee_id", "=", leaver).execute();
  await db.updateTable("pay_plans").set({ base_rate: 1 }).where("employee_id", "=", stays).execute();
  const before = await readStoredLines();

  await expect(calls.recompute(id)).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: "The employee has no pay plan for this period.", details: { field: "employeeId" } },
  });

  const after = await readStoredLines();
  expect(after).toEqual(before);
});

test("a recompute marks no shortage, installment or loan and leaves the run a draft", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  await insertShortage({ db, employeeId, cash: 300 });
  const loanId = randomUUID();
  await insertLoan({ db, id: loanId, employeeId, status: "released" });
  await insertInstallment({ db, loanId, seq: 1, principalPart: 500, due: "2026-06-05" });
  const { id } = await calls.create(WEEK);

  const run = await calls.recompute(id);

  const shortages = await db.selectFrom("shortages").select("deducted_run_id as runId").execute();
  const installments = await db.selectFrom("installments").select(["paid", "pay_run_id as runId"]).execute();
  const loans = await db.selectFrom("loans").select("status").execute();
  expect(run.status).toBe("draft");
  expect(run.lines[0]?.deductions).toHaveLength(2);
  expect(shortages).toEqual([{ runId: null }]);
  expect(installments).toEqual([{ paid: false, runId: null }]);
  expect(loans).toEqual([{ status: "released" }]);
});

test("a null id, an unknown id and a finalized run are refused", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 100 } });
  const { id } = await calls.create(WEEK);
  await calls.finalize(id);
  await db.updateTable("pay_plans").set({ base_rate: 900 }).where("employee_id", "=", employeeId).execute();
  const before = await readStoredLines();

  await expect(calls.recompute(null)).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field: "id" } } });
  await expect(calls.recompute(randomUUID())).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Pay run not found." } });

  await expect(calls.recompute(id)).rejects.toMatchObject({
    statusCode: 409,
    body: { code: "payroll.finalized", message: "This pay run is finalized." },
  });

  const after = await readStoredLines();
  expect(after).toEqual(before);
});
