import { randomUUID } from "node:crypto";
import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayAdjustment } from "../../support/insertPayAdjustment.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const CREATED_AT = "2026-01-01T00:00:00.000Z";
const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027301";
const MIDDLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027302";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027303";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let calls: ReturnType<typeof toPayRunCalls>;
let ownerId: string;

const toDeduction = (amount: number): TPayLineDeduction => ({ kind: "advance", amount, refId: null, note: "Advance" });

const addEmployee = async ({ id = randomUUID(), firstName, lastName }: { id?: string; firstName?: string; lastName?: string } = {}) => {
  await insertEmployee({ db: seeded.db, id, roleId: BUILTIN_ROLE_IDS.cashier, firstName, lastName });

  return id;
};

const addRun = (options: Omit<Parameters<typeof insertPayRun>[0], "db">) => insertPayRun({ db: seeded.db, ...options });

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

test("the runs are listed by the latest start, then the lower id", async () => {
  await addRun({ id: HIGH_ID, frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  await addRun({ id: MIDDLE_ID, frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
  await addRun({ id: LOW_ID, frequency: "weekly", periodStart: "2026-05-25", periodEnd: "2026-05-31" });
  const latestId = await addRun({ id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000027309", periodStart: "2026-06-08", periodEnd: "2026-06-14" });

  const runs = await calls.list();

  expect(runs.map(({ id }) => id)).toEqual([latestId, MIDDLE_ID, HIGH_ID, LOW_ID]);
});

test("the totals of each run add up its own lines, also above the highest stored number", async () => {
  const { db } = seeded;
  const first = await addEmployee();
  const second = await addEmployee();
  const bigId = await addRun({ id: HIGH_ID, periodStart: "2026-06-08", periodEnd: "2026-06-14" });
  const smallId = await addRun({ id: MIDDLE_ID, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  const emptyId = await addRun({ id: LOW_ID, periodStart: "2026-05-25", periodEnd: "2026-05-31" });

  await insertPayLine({
    db,
    runId: bigId,
    employeeId: first,
    base: 2_000_000_000,
    incentive: 2_000_000_000,
    adjustments: 1000,
    deductions: [toDeduction(300), toDeduction(45)],
    net: 1_999_000_000,
  });

  await insertPayLine({
    db,
    runId: bigId,
    employeeId: second,
    base: 2_000_000_000,
    incentive: 5,
    adjustments: -7,
    deductions: [toDeduction(9)],
    net: 2_000_000_000,
  });

  await insertPayLine({ db, runId: smallId, employeeId: first, base: 10, incentive: 20, adjustments: 30, deductions: [toDeduction(5)], net: 55 });

  const runs = await calls.list();
  const detail = await calls.get(bigId);

  const totals = runs.map(({ id, grossTotal, deductionsTotal, netTotal }) => ({ id, grossTotal, deductionsTotal, netTotal }));

  expect(totals).toEqual([
    { id: bigId, grossTotal: 6_000_000_998, deductionsTotal: 354, netTotal: 3_999_000_000 },
    { id: smallId, grossTotal: 60, deductionsTotal: 5, netTotal: 55 },
    { id: emptyId, grossTotal: 0, deductionsTotal: 0, netTotal: 0 },
  ]);

  expect(detail).toMatchObject({ grossTotal: 6_000_000_998, deductionsTotal: 354, netTotal: 3_999_000_000 });
});

test("a run says who finalized it, and a draft says nobody", async () => {
  const { db } = seeded;

  const finalizedId = await addRun({
    frequency: "monthly",
    periodStart: "2026-05-01",
    periodEnd: "2026-05-31",
    status: "finalized",
    finalizedBy: ownerId,
    finalizedAt: "2026-06-08T01:02:03.004Z",
  });
  const draftId = await addRun({ periodStart: "2026-04-06", periodEnd: "2026-04-12" });
  const stored = await db.selectFrom("pay_runs").select(["id", "updated_at as updatedAt"]).execute();
  const updatedAtOf = (runId: string) => stored.find(({ id }) => id === runId)?.updatedAt.toISOString();

  const runs = await calls.list();

  expect(runs).toEqual([
    {
      id: finalizedId,
      frequency: "monthly",
      periodStart: "2026-05-01",
      periodEnd: "2026-05-31",
      status: "finalized",
      finalizedById: ownerId,
      finalizedByName: "Demo Owner",
      finalizedAt: "2026-06-08T01:02:03.004Z",
      grossTotal: 0,
      deductionsTotal: 0,
      netTotal: 0,
      createdAt: CREATED_AT,
      updatedAt: updatedAtOf(finalizedId),
    },
    {
      id: draftId,
      frequency: "weekly",
      periodStart: "2026-04-06",
      periodEnd: "2026-04-12",
      status: "draft",
      finalizedById: null,
      finalizedByName: null,
      finalizedAt: null,
      grossTotal: 0,
      deductionsTotal: 0,
      netTotal: 0,
      createdAt: CREATED_AT,
      updatedAt: updatedAtOf(draftId),
    },
  ]);
});

describe("one run", () => {
  test("lists its lines by last name, first name and employee id, with capitals and accents in place", async () => {
    const { db } = seeded;
    const runId = await addRun({ periodStart: "2026-06-01", periodEnd: "2026-06-07" });

    const names = [
      { firstName: "Asa", lastName: "Zamora" },
      { firstName: "Asa", lastName: "Santab" },
      { firstName: "Carl", lastName: "Bautista" },
      { firstName: "ben", lastName: "Bautista" },
      { firstName: "Álex", lastName: "Bautista" },
      { firstName: "Asa", lastName: "Santa Cruz" },
      { firstName: "Asa", lastName: "álvarez" },
      { firstName: "Asa", lastName: "abad" },
    ];
    const ids: string[] = [];

    for (const name of names) {
      ids.push(await addEmployee(name));
    }

    const highTwin = await addEmployee({ id: "ffffffff-0b0d-4c1e-9d3a-5f0000027399", firstName: "Ben", lastName: "Cruz" });
    const lowTwin = await addEmployee({ id: "00000000-0b0d-4c1e-9d3a-5f0000027398", firstName: "Ben", lastName: "Cruz" });

    for (const employeeId of [...ids, highTwin, lowTwin]) {
      await insertPayLine({ db, runId, employeeId });
    }

    const run = await calls.get(runId);

    expect(run.lines.map(({ employeeName }) => employeeName)).toEqual([
      "Asa abad",
      "Asa álvarez",
      "Álex Bautista",
      "ben Bautista",
      "Carl Bautista",
      "Ben Cruz",
      "Ben Cruz",
      "Asa Santa Cruz",
      "Asa Santab",
      "Asa Zamora",
    ]);

    expect(run.lines.slice(5, 7).map(({ employeeId }) => employeeId)).toEqual([lowTwin, highTwin]);
  });

  test("gives each line its own stored amounts and adjustments in the order they were made", async () => {
    const { db } = seeded;
    const employeeId = await addEmployee();
    const otherId = await addEmployee({ lastName: "Other" });
    const runId = await addRun({ periodStart: "2026-06-01", periodEnd: "2026-06-07" });
    const otherRunId = await addRun({ periodStart: "2026-05-25", periodEnd: "2026-05-31" });

    const deductions: TPayLineDeduction[] = [
      { kind: "loan", amount: 20, refId: LOW_ID, note: "Installment 1 of 2" },
      { kind: "advance", amount: 10, refId: HIGH_ID, note: "Advance" },
    ];

    await insertPayLine({
      db,
      runId,
      employeeId,
      daysWorkedOverride: 4,
      base: 100,
      incentive: 20,
      adjustments: 3,
      deductions,
      creditHeld: 7,
      creditRecovered: 6,
      carriedOver: 5,
      net: 500,
    });

    await db.updateTable("pay_lines").set({ days_worked: 9, delivered: 8, paid_leave_days: 2, unpaid_leave_days: 1 }).execute();
    await insertPayLine({ db, runId: otherRunId, employeeId, base: 999 });
    await insertPayAdjustment({ db, id: MIDDLE_ID, runId, employeeId, amount: 2, reason: "Second", createdAt: "2026-06-10T00:00:00Z" });
    await insertPayAdjustment({ db, id: LOW_ID, runId, employeeId, amount: 4, reason: "First", createdAt: "2026-06-10T00:00:00Z" });
    await insertPayAdjustment({ db, id: HIGH_ID, runId, employeeId, amount: -3, reason: "Earlier", createdAt: "2026-06-09T00:00:00Z" });
    await insertPayAdjustment({ db, runId: otherRunId, employeeId, amount: 50 });
    await insertPayAdjustment({ db, runId, employeeId: otherId, amount: 60 });

    const run = await calls.get(runId);

    const adjustment = { runId, employeeId, employeeName: "Asa King", createdById: ownerId, createdByName: "Demo Owner" };
    const updatedAt = expect.any(String);

    expect(run.lines).toEqual([
      {
        runId,
        employeeId,
        employeeName: "Asa King",
        daysWorked: 9,
        daysWorkedOverride: 4,
        delivered: 8,
        base: 100,
        incentive: 20,
        adjustments: [
          { ...adjustment, id: HIGH_ID, amount: -3, reason: "Earlier", createdAt: "2026-06-09T00:00:00.000Z", updatedAt },
          { ...adjustment, id: LOW_ID, amount: 4, reason: "First", createdAt: "2026-06-10T00:00:00.000Z", updatedAt },
          { ...adjustment, id: MIDDLE_ID, amount: 2, reason: "Second", createdAt: "2026-06-10T00:00:00.000Z", updatedAt },
        ],
        adjustmentsTotal: 3,
        deductions,
        deductionsTotal: 30,
        creditHeld: 7,
        creditRecovered: 6,
        creditPayback: 407,
        paidLeaveDays: 2,
        unpaidLeaveDays: 1,
        carriedOver: 5,
        gross: 123,
        net: 500,
      },
    ]);
  });

  test("is refused for a null id and an unknown id", async () => {
    await expect(calls.get(null)).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field: "id" } } });
    await expect(calls.get(randomUUID())).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Pay run not found." } });
  });
});
