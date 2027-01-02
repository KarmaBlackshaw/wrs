import { randomUUID } from "node:crypto";
import type { TPayFrequency } from "@wrs/contract/employee";
import type { TPayRunCreate } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addContainerTrip } from "../../support/addContainerTrip.ts";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { addRiderPayCase } from "../../support/addRiderPayCase.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { setActive } from "../../support/setActive.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
const OVERLAP_MESSAGE = "This period overlaps another pay run.";
const DRAFT_MESSAGE = "Finalize the open draft run first.";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let calls: ReturnType<typeof toPayRunCalls>;

const readRuns = () => seeded.db.selectFrom("pay_runs").selectAll().execute();

const readStoredLine = (runId: string, employeeId: string) =>
  seeded.db.selectFrom("pay_lines").selectAll().where("run_id", "=", runId).where("employee_id", "=", employeeId).executeTakeFirstOrThrow();

const toEmployeeIds = (lines: readonly { employeeId: string }[]) => lines.map(({ employeeId }) => employeeId).sort();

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

test("a rider line holds every part of the pay, in the answer and in the stored row", async () => {
  const { db } = seeded;
  const { riderId, deductions } = await addRiderPayCase(db);

  const run = await calls.create(WEEK);

  const stored = await readStoredLine(run.id, riderId);
  const [saved] = await db.selectFrom("pay_runs").selectAll().where("id", "=", run.id).execute();

  expect(run.lines).toEqual([
    {
      runId: run.id,
      employeeId: riderId,
      employeeName: "Asa King",
      daysWorked: 3,
      daysWorkedOverride: null,
      delivered: 10,
      base: 200_004,
      incentive: 3500,
      adjustments: [],
      adjustmentsTotal: 0,
      deductions,
      deductionsTotal: 26_000,
      creditHeld: 8500,
      creditRecovered: 1500,
      creditPayback: 0,
      paidLeaveDays: 1,
      unpaidLeaveDays: 0,
      carriedOver: 0,
      gross: 203_504,
      net: 177_504,
    },
  ]);

  expect(run).toMatchObject({ ...WEEK, status: "draft", grossTotal: 203_504, deductionsTotal: 26_000, netTotal: 177_504 });

  expect(stored).toEqual({
    run_id: run.id,
    employee_id: riderId,
    days_worked: 3,
    days_worked_override: null,
    delivered: 10,
    base: 200_004,
    incentive: 3500,
    adjustments: 0,
    deductions,
    credit_held: 8500,
    credit_recovered: 1500,
    paid_leave_days: 1,
    unpaid_leave_days: 0,
    carried_over: 0,
    net: 177_504,
  });

  expect(saved).toMatchObject({
    frequency: "weekly",
    period_start: "2026-06-01",
    period_end: "2026-06-07",
    status: "draft",
    created_at: new Date(NOW),
    finalized_by: null,
    finalized_at: null,
  });
});

test("unpaid leave and what does not fit under the cap are stored for somebody paid per period", async () => {
  const { db } = seeded;

  const employeeId = await addPayEmployee({
    db,
    plan: { frequency: "semi_monthly", rateBasis: "per_period", baseRate: 1_000_001, deductionCapPct: 12.75, ptoDaysOverride: 2, restWeekday: 0 },
  });
  await insertAbsence({ db, id: randomUUID(), employeeId, from: "2026-06-01", to: "2026-06-05" });
  const shortageId = await insertShortage({ db, employeeId, cash: 50_000 });

  const run = await calls.create({ frequency: "semi_monthly", periodStart: "2026-06-01", periodEnd: "2026-06-15" });

  const stored = await readStoredLine(run.id, employeeId);

  expect(stored).toMatchObject({
    days_worked: 8,
    delivered: 0,
    base: 1_000_001,
    incentive: 0,
    deductions: [
      { kind: "shortage", amount: 50_000, refId: shortageId, note: "Trip · 2 Jun" },
      { kind: "unpaid_leave", amount: 77_500, refId: null, note: "3 days over PTO" },
    ],
    credit_held: 0,
    credit_recovered: 0,
    paid_leave_days: 2,
    unpaid_leave_days: 3,
    carried_over: 153_269,
    net: 872_501,
  });
});

test("credit paid back after it was deducted is returned in the line", async () => {
  const { db } = seeded;
  const riderId = await addPayEmployee({ db, role: "rider", plan: { rateBasis: "per_period", baseRate: 100_000 } });
  const customerId = randomUUID();
  await insertCustomer({ db, id: customerId });
  const tripId = await insertTrip({ db, riderId, loadedAt: "2026-05-25T01:00:00Z", status: "open" });
  await insertDelivery({ db, customerId, tripId, amount: 1000, createdAt: "2026-05-25T02:00:00Z" });
  const previousRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  await insertPayLine({ db, runId: previousRunId, employeeId: riderId, creditHeld: 5200 });

  const run = await calls.create(WEEK);

  expect(run.lines).toMatchObject([{ daysWorked: 0, creditHeld: 0, creditRecovered: 4200, creditPayback: 4200, gross: 100_000, net: 104_200 }]);
});

test("only active employees with a plan of the frequency on the last day get a line", async () => {
  const { db } = seeded;
  const open = await addPayEmployee({ db });
  const startsLastDay = await addPayEmployee({ db, plan: { effectiveFrom: "2026-06-07" } });
  const endsLastDay = await addPayEmployee({ db, plan: { effectiveTo: "2026-06-07" } });
  const hiredInside = await addPayEmployee({ db, hireDate: "2026-06-04", plan: { effectiveFrom: "2026-06-04" } });
  const twoPlans = await addPayEmployee({ db });
  await insertPayPlan({ db, employeeId: twoPlans, effectiveFrom: "2026-06-02" });
  await addPayEmployee({ db, plan: { effectiveTo: "2026-06-06" } });
  await addPayEmployee({ db, plan: { effectiveFrom: "2026-06-08" } });
  await addPayEmployee({ db, plan: { frequency: "monthly" } });
  const inactive = await addPayEmployee({ db });
  await setActive({ db, employeeId: inactive, isActive: false });
  await insertEmployee({ db, id: randomUUID(), roleId: BUILTIN_ROLE_IDS.cashier });

  const run = await calls.create(WEEK);

  expect(toEmployeeIds(run.lines)).toEqual([open, startsLastDay, endsLastDay, hiredInside, twoPlans].sort());
});

test("a line of a run of another frequency does not bring its employee into a new run", async () => {
  const { db } = seeded;
  const weekly = await addPayEmployee({ db });
  const monthly = await addPayEmployee({ db, plan: { frequency: "monthly" } });
  const monthlyRunId = await insertPayRun({ db, frequency: "monthly", periodStart: "2026-05-01", periodEnd: "2026-05-31", status: "finalized" });
  await insertPayLine({ db, runId: monthlyRunId, employeeId: monthly });

  const run = await calls.create(WEEK);

  expect(toEmployeeIds(run.lines)).toEqual([weekly]);
});

test("a line of an older run of the same frequency does not bring back somebody no longer active", async () => {
  const { db } = seeded;
  const active = await addPayEmployee({ db });
  const inactive = await addPayEmployee({ db });
  await setActive({ db, employeeId: inactive, isActive: false });
  const olderRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  await insertPayLine({ db, runId: olderRunId, employeeId: inactive });

  const run = await calls.create(WEEK);

  expect(toEmployeeIds(run.lines)).toEqual([active]);
});

test("somebody hired after the period whose plan covers it gets a line", async () => {
  const hiredLater = await addPayEmployee({ db: seeded.db, hireDate: "2026-06-20" });

  const run = await calls.create(WEEK);

  expect(toEmployeeIds(run.lines)).toEqual([hiredLater]);
});

test.each<TPayFrequency>(["daily", "weekly", "semi_monthly", "monthly"])("a %s run takes the employees of that frequency only", async (frequency) => {
  const { db } = seeded;
  const frequencies: TPayFrequency[] = ["daily", "weekly", "semi_monthly", "monthly"];
  const employeeIds = new Map<TPayFrequency, string>();

  for (const planFrequency of frequencies) {
    employeeIds.set(planFrequency, await addPayEmployee({ db, plan: { frequency: planFrequency } }));
  }

  const run = await calls.create({ ...WEEK, frequency });

  expect(toEmployeeIds(run.lines)).toEqual([employeeIds.get(frequency)]);
});

test("the plan on the last day pays the whole period", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 100, effectiveTo: "2026-06-03" } });
  await insertPayPlan({ db, employeeId, baseRate: 200, effectiveFrom: "2026-06-04" });

  const run = await calls.create(WEEK);

  expect(run.lines).toMatchObject([{ daysWorked: 7, base: 1400 }]);
});

test("a run with nobody to pay has no lines and totals of 0", async () => {
  const run = await calls.create(WEEK);

  expect(run).toMatchObject({ lines: [], grossTotal: 0, deductionsTotal: 0, netTotal: 0, status: "draft" });
});

test("when a line cannot be computed, no run is saved", async () => {
  const { db } = seeded;
  await addPayEmployee({ db });
  await db.deleteFrom("settings").where("key", "=", "pay.deductionCapPct").execute();

  await expect(calls.create(WEEK)).rejects.toMatchObject({ statusCode: 422, body: { code: "setting.not_set" } });

  const runs = await readRuns();
  expect(runs).toEqual([]);
});

test("a run of one day can be made", async () => {
  const run = await calls.create({ frequency: "daily", periodStart: "2026-06-01", periodEnd: "2026-06-01" });

  expect(run).toMatchObject({ periodStart: "2026-06-01", periodEnd: "2026-06-01" });
});

test("a period that starts after its end is refused before the overlap", async () => {
  await insertPayRun({ db: seeded.db, periodStart: "2026-06-01", periodEnd: "2026-06-30" });

  await expect(calls.create({ ...WEEK, periodStart: "2026-06-08" })).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "validation", message: "The period must start on or before its end.", details: { field: "periodEnd" } },
  });
});

describe("another run of the same frequency", () => {
  const addExisting = (frequency: TPayFrequency = "weekly") =>
    insertPayRun({ db: seeded.db, frequency, periodStart: "2026-06-08", periodEnd: "2026-06-14", status: "finalized" });

  test.each([
    { name: "shares the first day", periodStart: "2026-06-01", periodEnd: "2026-06-08" },
    { name: "shares the last day", periodStart: "2026-06-14", periodEnd: "2026-06-20" },
    { name: "is around the new period", periodStart: "2026-06-09", periodEnd: "2026-06-10" },
    { name: "is inside the new period", periodStart: "2026-06-01", periodEnd: "2026-06-30" },
  ])("is refused when it $name", async ({ periodStart, periodEnd }) => {
    const runId = await addExisting();

    await expect(calls.create({ frequency: "weekly", periodStart, periodEnd })).rejects.toMatchObject({
      statusCode: 409,
      body: { code: "payroll.overlap", message: OVERLAP_MESSAGE, details: { runId } },
    });

    const runs = await readRuns();
    expect(runs).toHaveLength(1);
  });

  test.each([
    { name: "right before it", periodStart: "2026-06-01", periodEnd: "2026-06-07" },
    { name: "right after it", periodStart: "2026-06-15", periodEnd: "2026-06-21" },
  ])("leaves room $name", async ({ periodStart, periodEnd }) => {
    await addExisting();

    const run = await calls.create({ frequency: "weekly", periodStart, periodEnd });

    expect(run).toMatchObject({ periodStart, periodEnd });
  });

  test("does not count for another frequency, finalized or draft", async () => {
    await addExisting("monthly");
    await insertPayRun({ db: seeded.db, frequency: "daily", periodStart: "2026-06-08", periodEnd: "2026-06-08" });

    const run = await calls.create({ frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" });

    expect(run.status).toBe("draft");
  });

  test("stops a new run while it is a draft, also far from the new period", async () => {
    const runId = await insertPayRun({ db: seeded.db, periodStart: "2026-03-02", periodEnd: "2026-03-08" });

    await expect(calls.create(WEEK)).rejects.toMatchObject({
      statusCode: 409,
      body: { code: "payroll.overlap", message: DRAFT_MESSAGE, details: { runId } },
    });
  });

  test("stops a new run while it is a draft, also when it is later than the new period", async () => {
    const runId = await insertPayRun({ db: seeded.db, periodStart: "2026-06-15", periodEnd: "2026-06-21" });

    await expect(calls.create(WEEK)).rejects.toMatchObject({
      statusCode: 409,
      body: { code: "payroll.overlap", message: DRAFT_MESSAGE, details: { runId } },
    });
  });

  test("is reported as an overlap when there is also a draft", async () => {
    const runId = await addExisting();
    await insertPayRun({ db: seeded.db, periodStart: "2026-03-02", periodEnd: "2026-03-08" });

    await expect(calls.create({ frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" })).rejects.toMatchObject({
      body: { message: OVERLAP_MESSAGE, details: { runId } },
    });
  });
});

describe("the rider pay follows the trips.drive permission, not the role", () => {
  const addDriver = async ({ role, effect }: { role: "washer" | "rider"; effect: "grant" | "remove" }) => {
    const { db } = seeded;
    const productId = randomUUID();
    await insertProduct({ db, id: productId, name: `Driven ${productId}`, containerType: "slim" });
    const employeeId = await addPayEmployee({ db, role });
    await db.insertInto("employee_permission_overrides").values({ employee_id: employeeId, permission: "trips.drive", effect }).execute();
    await addContainerTrip({ db, riderId: employeeId, loadedAt: "2026-06-02T01:00:00Z", productId, qty: 103 });
  };

  test("a washer who was given it is paid for trip days and containers", async () => {
    await addDriver({ role: "washer", effect: "grant" });

    const run = await calls.create(WEEK);

    expect(run.lines).toMatchObject([{ daysWorked: 1, delivered: 103, incentive: 1500, base: 50_000 }]);
  });

  test("a rider who lost it is paid for working days only", async () => {
    await addDriver({ role: "rider", effect: "remove" });

    const run = await calls.create(WEEK);

    expect(run.lines).toMatchObject([{ daysWorked: 7, delivered: 0, incentive: 0, base: 350_000 }]);
  });
});
