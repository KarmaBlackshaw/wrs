import { randomUUID } from "node:crypto";
import { meSummarySchema } from "@wrs/contract/me";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runRpc } from "../../support/runRpc.ts";

const NOW = "2026-06-15T04:00:00.000Z";
const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028401";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028402";
const TOP_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000028409";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

const addEmployee = async () => {
  const id = randomUUID();
  await insertEmployee({ db: seeded.db, id, roleId: BUILTIN_ROLE_IDS.washer });
  await seeded.db.updateTable("employees").set({ hire_date: "2026-04-15" }).where("id", "=", id).execute();

  return id;
};

const readSummary = async (actorId: string, now = NOW) => {
  const result = await runRpc({ db: seeded.db, fn: "get_me_summary", rawArgs: {}, actorId, now: new Date(now) });

  return meSummarySchema.parse(result);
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

test("lists the own lines of finalized runs, by the latest end, then the higher run id", async () => {
  const { db } = seeded;
  const me = await addEmployee();
  const other = await addEmployee();
  const finalized = { db, status: "finalized", finalizedAt: "2026-07-01T00:00:00Z" } as const;
  await insertPayRun({ ...finalized, id: LOW_ID, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  await insertPayRun({ ...finalized, id: HIGH_ID, frequency: "monthly", periodStart: "2026-05-08", periodEnd: "2026-06-07" });
  await insertPayRun({ db, id: TOP_ID, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
  const draftId = await insertPayRun({ db, periodStart: "2026-06-08", periodEnd: "2026-06-14" });
  const theirsId = await insertPayRun({ ...finalized, periodStart: "2026-06-15", periodEnd: "2026-06-21" });
  await insertPayLine({ db, runId: LOW_ID, employeeId: me, base: 5000, net: 102 });
  await insertPayLine({ db, runId: HIGH_ID, employeeId: me, base: 5000, net: 101 });
  await insertPayLine({ db, runId: TOP_ID, employeeId: me, base: 5000, net: -103 });
  await insertPayLine({ db, runId: draftId, employeeId: me, net: 104 });
  await insertPayLine({ db, runId: theirsId, employeeId: other, net: 900 });
  await insertPayLine({ db, runId: HIGH_ID, employeeId: other, net: 901 });

  const mine = await readSummary(me);
  const theirs = await readSummary(other);

  expect(mine.payslips).toEqual([
    { runId: HIGH_ID, periodStart: "2026-05-08", periodEnd: "2026-06-07", net: 101 },
    { runId: LOW_ID, periodStart: "2026-06-01", periodEnd: "2026-06-07", net: 102 },
    { runId: TOP_ID, periodStart: "2026-05-25", periodEnd: "2026-05-31", net: -103 },
  ]);

  expect(theirs.payslips.map(({ net }) => net)).toEqual([900, 901]);
});

test("lists the own loans, newest first, then the higher id, each with its next payment", async () => {
  const { db } = seeded;
  const me = await addEmployee();
  const other = await addEmployee();
  const createdAt = "2026-06-02T00:00:00.000Z";
  await insertLoan({ db, id: LOW_ID, employeeId: me, status: "released", createdAt });
  await insertLoan({ db, id: HIGH_ID, employeeId: me, type: "advance", method: null, termMonths: null, principal: 500, createdAt });
  await insertLoan({ db, id: TOP_ID, employeeId: me, principal: 700, status: "rejected", createdAt: "2026-06-01T00:00:00Z" });
  await insertLoan({ db, id: randomUUID(), employeeId: other, createdAt: "2026-06-03T00:00:00Z" });
  await insertInstallment({ db, loanId: LOW_ID, seq: 1, principalPart: 300, paid: true });
  await insertInstallment({ db, loanId: LOW_ID, seq: 2, principalPart: 300, interestPart: 18, due: "2026-07-01" });
  await insertInstallment({ db, loanId: LOW_ID, seq: 3, principalPart: 300, due: "2026-08-01" });

  const { loans } = await readSummary(me);

  expect(loans.map(({ id }) => id)).toEqual([HIGH_ID, LOW_ID, TOP_ID]);
  expect(loans[0]).toMatchObject({ employeeId: me, balance: 500, nextInstallment: null, preview: { totalInterest: 0, installment: 500 } });

  expect(loans[1]).toMatchObject({
    employeeName: "Asa King",
    balance: 600,
    nextInstallment: { loanId: LOW_ID, seq: 2, due: "2026-07-01", principalPart: 300, interestPart: 18, paid: false, payRunId: null },
    preview: { totalInterest: 54, installment: 318 },
    createdAt,
  });
});

test("somebody who may view payroll reads only the own finalized payslips and own loans", async () => {
  const { db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  const other = await addEmployee();
  const period = { periodStart: "2026-06-01", periodEnd: "2026-06-07" };
  const runId = await insertPayRun({ db, ...period, status: "finalized", finalizedAt: "2026-07-01T00:00:00Z" });
  const draftId = await insertPayRun({ db, periodStart: "2026-06-08", periodEnd: "2026-06-14" });
  await insertPayLine({ db, runId, employeeId: other, net: 900 });
  await insertPayLine({ db, runId, employeeId: ownerId, net: 201 });
  await insertPayLine({ db, runId: draftId, employeeId: ownerId, net: 202 });
  await insertLoan({ db, id: LOW_ID, employeeId: ownerId });
  await insertLoan({ db, id: HIGH_ID, employeeId: other });

  const mine = await readSummary(ownerId);

  expect(mine.payslips).toEqual([{ runId, ...period, net: 201 }]);
  expect(mine.loans.map(({ id }) => id)).toEqual([LOW_ID]);
});

test("with no plan and no loans the lists are empty and the leave follows the setting and the hire date", async () => {
  const me = await addEmployee();

  const summary = await readSummary(me);

  expect(summary).toEqual({ payslips: [], loans: [], pto: { year: 2026, allowance: 3, used: 0, remaining: 3 } });
});

test("fails when the plan has no leave days and the setting is not set", async () => {
  const { db } = seeded;
  const me = await addEmployee();
  await insertPayPlan({ db, employeeId: me });
  await db.deleteFrom("settings").where("key", "=", "pto.daysPerYear").execute();

  await expect(readSummary(me)).rejects.toMatchObject({ statusCode: 422, body: { code: "setting.not_set", details: { key: "pto.daysPerYear" } } });
});

test.each([
  { now: "2026-12-31T15:59:59.999Z", pto: { year: 2026, allowance: 3, used: 2, remaining: 1 } },
  { now: "2026-12-31T16:00:00.000Z", pto: { year: 2027, allowance: 5, used: 4, remaining: 1 } },
])("at $now counts the own leave of the year at the station", async ({ now, pto }) => {
  const { db } = seeded;
  const me = await addEmployee();
  const other = await addEmployee();
  await insertPayPlan({ db, employeeId: me, restWeekday: 0 });
  await insertAbsence({ db, id: randomUUID(), employeeId: me, from: "2026-12-30", to: "2027-01-05" });
  await insertAbsence({ db, id: randomUUID(), employeeId: other, from: "2026-12-28", to: "2027-01-08" });

  const summary = await readSummary(me, now);

  expect(summary.pto).toEqual(pto);
});
