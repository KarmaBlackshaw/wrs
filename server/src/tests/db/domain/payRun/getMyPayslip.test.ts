import { randomUUID } from "node:crypto";
import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayAdjustment } from "../../support/insertPayAdjustment.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runRpc } from "../../support/runRpc.ts";

const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028301";
const MIDDLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028302";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028303";

const DEDUCTIONS: TPayLineDeduction[] = [
  { kind: "loan", amount: 11, refId: HIGH_ID, note: "Installment 1 of 2" },
  { kind: "advance", amount: 13, refId: LOW_ID, note: "Advance" },
];

const NOT_FINALIZED = {
  statusCode: 404,
  body: { code: "payroll.run_not_finalized", message: "The payslip is available once the run is finalized." },
};
const NO_PAYSLIP = { statusCode: 404, body: { code: "not_found", message: "Payslip not found." } };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const addEmployee = async (firstName: string) => {
  const id = randomUUID();
  await insertEmployee({ db: seeded.db, id, roleId: BUILTIN_ROLE_IDS.washer, firstName, lastName: "Payslip" });

  return id;
};

const addRun = (options: Partial<Omit<Parameters<typeof insertPayRun>[0], "db">> = {}) =>
  insertPayRun({
    db: seeded.db,
    periodStart: "2026-06-01",
    periodEnd: "2026-06-30",
    status: "finalized",
    finalizedAt: "2026-07-01T01:02:03.456Z",
    ...options,
  });

const readPayslip = (actorId: string, runId: string | null) => runRpc({ db: seeded.db, fn: "get_my_payslip", rawArgs: { run_id: runId }, actorId });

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

test("gives every person the own line of the asked run, with the own adjustments in the order they were made", async () => {
  const { db } = seeded;
  const pia = await addEmployee("Pia");
  const rey = await addEmployee("Rey");
  const olderId = await addRun({ periodStart: "2026-05-01", periodEnd: "2026-05-31" });
  await insertPayLine({ db, runId: olderId, employeeId: pia, base: 999, net: 999 });
  const runId = await addRun({ frequency: "monthly" });
  await insertPayLine({ db, runId, employeeId: rey, base: 5000, adjustments: 60, net: 5060 });

  await insertPayLine({
    db,
    runId,
    employeeId: pia,
    daysWorkedOverride: 4,
    base: 1001,
    incentive: 203,
    adjustments: 35,
    deductions: DEDUCTIONS,
    creditHeld: 17,
    creditRecovered: 19,
    carriedOver: 23,
    net: 1222,
  });

  await db
    .updateTable("pay_lines")
    .set({ days_worked: 5, delivered: 29, paid_leave_days: 2, unpaid_leave_days: 1 })
    .where("run_id", "=", runId)
    .where("employee_id", "=", pia)
    .execute();

  await insertPayAdjustment({ db, id: MIDDLE_ID, runId, employeeId: pia, amount: 2, reason: "Third", createdAt: "2026-06-10T00:00:00Z" });
  await insertPayAdjustment({ db, id: LOW_ID, runId, employeeId: pia, amount: 30, reason: "Second", createdAt: "2026-06-10T00:00:00Z" });
  await insertPayAdjustment({ db, id: HIGH_ID, runId, employeeId: pia, amount: 3, reason: "First", createdAt: "2026-06-09T00:00:00Z" });
  await insertPayAdjustment({ db, runId, employeeId: rey, amount: 60 });
  await insertPayAdjustment({ db, runId: olderId, employeeId: pia, amount: 50 });

  const mine = await readPayslip(pia, runId);
  const theirs = await readPayslip(rey, runId);

  const adjustment = { runId, employeeId: pia, employeeName: "Pia Payslip", createdById: ownerId, createdByName: "Demo Owner" };
  const updatedAt = expect.any(String);

  expect(mine).toEqual({
    runId,
    employeeId: pia,
    employeeName: "Pia Payslip",
    daysWorked: 5,
    daysWorkedOverride: 4,
    delivered: 29,
    base: 1001,
    incentive: 203,
    adjustments: [
      { ...adjustment, id: HIGH_ID, amount: 3, reason: "First", createdAt: "2026-06-09T00:00:00.000Z", updatedAt },
      { ...adjustment, id: LOW_ID, amount: 30, reason: "Second", createdAt: "2026-06-10T00:00:00.000Z", updatedAt },
      { ...adjustment, id: MIDDLE_ID, amount: 2, reason: "Third", createdAt: "2026-06-10T00:00:00.000Z", updatedAt },
    ],
    adjustmentsTotal: 35,
    deductions: DEDUCTIONS,
    deductionsTotal: 24,
    creditHeld: 17,
    creditRecovered: 19,
    creditPayback: 7,
    paidLeaveDays: 2,
    unpaidLeaveDays: 1,
    carriedOver: 23,
    gross: 1239,
    net: 1222,
    frequency: "monthly",
    periodStart: "2026-06-01",
    periodEnd: "2026-06-30",
    finalizedAt: "2026-07-01T01:02:03.456Z",
  });

  expect(theirs).toMatchObject({ employeeId: rey, base: 5000, net: 5060, adjustments: [{ amount: 60 }] });
});

test("somebody who may view payroll reads only the own line too", async () => {
  const { db } = seeded;
  const pia = await addEmployee("Pia");
  const runId = await addRun();
  await insertPayLine({ db, runId, employeeId: pia, base: 3001, net: 3002 });

  await expect(readPayslip(ownerId, runId)).rejects.toMatchObject(NO_PAYSLIP);

  await insertPayLine({ db, runId, employeeId: ownerId, base: 4001, net: 4002 });
  const own = await readPayslip(ownerId, runId);

  expect(own).toMatchObject({ employeeId: ownerId, base: 4001, net: 4002 });
});

test("a null id and an unknown run are refused", async () => {
  const pia = await addEmployee("Pia");

  await expect(readPayslip(pia, null)).rejects.toMatchObject({
    statusCode: 400,
    body: { code: "validation", message: "Some fields are invalid.", details: { field: "runId" } },
  });

  await expect(readPayslip(pia, randomUUID())).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Pay run not found." } });
});

test.each<{ name: string; status: "draft" | "finalized"; finalizedAt?: string; hasLine: boolean; isOwner?: boolean; refusal: object }>([
  { name: "a draft with an own line", status: "draft", hasLine: true, refusal: NOT_FINALIZED },
  { name: "a draft without an own line", status: "draft", hasLine: false, refusal: NOT_FINALIZED },
  { name: "a draft that has a finalize time", status: "draft", finalizedAt: "2026-07-01T00:00:00Z", hasLine: true, refusal: NOT_FINALIZED },
  { name: "a finalized run without a finalize time", status: "finalized", hasLine: true, refusal: NOT_FINALIZED },
  { name: "a finalized run without an own line", status: "finalized", finalizedAt: "2026-07-01T00:00:00Z", hasLine: false, refusal: NO_PAYSLIP },
  { name: "the owner's draft with an own line", status: "draft", hasLine: true, isOwner: true, refusal: NOT_FINALIZED },
  {
    name: "the owner's draft with a finalize time",
    status: "draft",
    finalizedAt: "2026-07-01T00:00:00Z",
    hasLine: true,
    isOwner: true,
    refusal: NOT_FINALIZED,
  },
])("$name shows no payslip", async ({ status, finalizedAt, hasLine, isOwner, refusal }) => {
  const { db } = seeded;
  const actorId = isOwner ? ownerId : await addEmployee("Pia");
  const rey = await addEmployee("Rey");
  const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-30", status, finalizedAt });
  await insertPayLine({ db, runId, employeeId: rey });

  if (hasLine) {
    await insertPayLine({ db, runId, employeeId: actorId });
  }

  await expect(readPayslip(actorId, runId)).rejects.toMatchObject(refusal);
});
