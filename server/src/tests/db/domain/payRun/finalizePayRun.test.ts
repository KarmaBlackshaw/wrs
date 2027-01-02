import { randomUUID } from "node:crypto";
import type { TPayRunCreate } from "@wrs/contract/payroll";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayAdjustment } from "../../support/insertPayAdjustment.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";

type TInstallment = { seq: number; due: string; principalPart?: number; paid?: boolean };

const NOW = "2026-06-15T04:00:00.000Z";
const FINALIZED_NOW = "2026-06-16T05:06:07.008Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let calls: ReturnType<typeof toPayRunCalls>;
let finalizer: ReturnType<typeof toPayRunCalls>;
let finalizerId: string;

const addLoan = async ({
  employeeId,
  type = "loan",
  status = "released",
  installments,
}: {
  employeeId: string;
  type?: "loan" | "advance";
  status?: "approved" | "released";
  installments: TInstallment[];
}) => {
  const id = randomUUID();
  await insertLoan({ db: seeded.db, id, employeeId, type, status });

  for (const { principalPart = 100, ...installment } of installments) {
    await insertInstallment({ db: seeded.db, loanId: id, principalPart, ...installment });
  }

  return id;
};

const readShortageRuns = async () => {
  const rows = await seeded.db.selectFrom("shortages").select(["id", "deducted_run_id as runId"]).execute();

  return Object.fromEntries(rows.map(({ id, runId }) => [id, runId]));
};

const readInstallments = async (loanId: string) =>
  seeded.db.selectFrom("installments").select(["seq", "paid", "pay_run_id as runId"]).where("loan_id", "=", loanId).orderBy("seq").execute();

const readLoanStatus = async (loanId: string) => {
  const { status } = await seeded.db.selectFrom("loans").select("status").where("id", "=", loanId).executeTakeFirstOrThrow();

  return status;
};

const readRun = (id: string) =>
  seeded.db
    .selectFrom("pay_runs")
    .select(["status", "finalized_by as finalizedBy", "finalized_at as finalizedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  const actorId = await readEmployeeId({ db, username: "owner" });
  finalizerId = await readEmployeeId({ db, username: "cashier" });
  calls = toPayRunCalls({ db, actorId, now: NOW });
  finalizer = toPayRunCalls({ db, actorId: finalizerId, now: FINALIZED_NOW });
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the run records who finalized it and when", async () => {
  await addPayEmployee({ db: seeded.db });
  const { id } = await calls.create(WEEK);

  const run = await finalizer.finalize(id);

  const saved = await readRun(id);
  expect(saved).toEqual({ status: "finalized", finalizedBy: finalizerId, finalizedAt: new Date(FINALIZED_NOW) });
  expect(run).toMatchObject({ status: "finalized", finalizedById: finalizerId, finalizedAt: FINALIZED_NOW, createdAt: NOW });
});

test("only the run of the call is finalized", async () => {
  await addPayEmployee({ db: seeded.db });
  const otherId = await insertPayRun({ db: seeded.db, frequency: "monthly", periodStart: "2026-05-01", periodEnd: "2026-05-31" });
  const { id } = await calls.create(WEEK);

  await finalizer.finalize(id);

  const other = await readRun(otherId);
  expect(other).toEqual({ status: "draft", finalizedBy: null, finalizedAt: null });
});

test("the shortages in the lines are marked once, also one of amount 0", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  const oldRunId = await insertPayRun({ db, periodStart: "2026-05-18", periodEnd: "2026-05-24", status: "finalized" });
  const otherRunId = await insertPayRun({ db, frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
  const openId = await insertShortage({ db, employeeId, cash: 4000 });
  const emptyId = await insertShortage({ db, employeeId, cash: 0, containers: 3 });
  const elsewhereId = await insertShortage({ db, employeeId, cash: 50, excludedRunId: otherRunId });
  const takenId = await insertShortage({ db, employeeId, cash: 900, deductedRunId: oldRunId });
  const dismissedId = await insertShortage({ db, employeeId, cash: 800, dismissedAt: "2026-06-03T00:00:00Z" });
  const excludedId = await insertShortage({ db, employeeId, cash: 700 });
  const { id } = await calls.create(WEEK);
  await db.updateTable("shortages").set({ excluded_run_id: id }).where("id", "=", excludedId).execute();

  await finalizer.finalize(id);

  const runs = await readShortageRuns();
  expect(runs).toEqual({ [openId]: id, [emptyId]: id, [elsewhereId]: id, [takenId]: oldRunId, [dismissedId]: null, [excludedId]: null });
});

test("the debts of every line are marked, not those of one line only", async () => {
  const { db } = seeded;
  const firstId = await addPayEmployee({ db });
  const secondId = await addPayEmployee({ db });
  const firstShortageId = await insertShortage({ db, employeeId: firstId, cash: 30 });
  const secondShortageId = await insertShortage({ db, employeeId: secondId, cash: 40 });
  const firstAdvanceId = await addLoan({ employeeId: firstId, type: "advance", installments: [{ seq: 1, due: "2026-06-05" }] });
  const secondAdvanceId = await addLoan({ employeeId: secondId, type: "advance", installments: [{ seq: 1, due: "2026-06-05" }] });
  const { id } = await calls.create(WEEK);

  await finalizer.finalize(id);

  const runs = await readShortageRuns();
  expect(runs).toEqual({ [firstShortageId]: id, [secondShortageId]: id });
  await expect(readInstallments(firstAdvanceId)).resolves.toEqual([{ seq: 1, paid: true, runId: id }]);
  await expect(readInstallments(secondAdvanceId)).resolves.toEqual([{ seq: 1, paid: true, runId: id }]);
  await expect(readLoanStatus(firstAdvanceId)).resolves.toBe("paid");
  await expect(readLoanStatus(secondAdvanceId)).resolves.toBe("paid");
});

test("the due installments of the listed loans are paid, and only loans with nothing left become paid", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  const oldRunId = await insertPayRun({ db, periodStart: "2026-05-18", periodEnd: "2026-05-24", status: "finalized" });
  const advanceId = await addLoan({ employeeId, type: "advance", installments: [{ seq: 1, due: "2026-06-05" }] });

  const openLoanId = await addLoan({
    employeeId,
    installments: [
      { seq: 1, due: "2026-05-01", paid: true },
      { seq: 2, due: "2026-06-07" },
      { seq: 3, due: "2026-06-08" },
    ],
  });
  await db.updateTable("installments").set({ pay_run_id: oldRunId }).where("loan_id", "=", openLoanId).where("seq", "=", 1).execute();

  const doneLoanId = await addLoan({
    employeeId,
    installments: [
      { seq: 1, due: "2026-05-15" },
      { seq: 2, due: "2026-06-01" },
    ],
  });
  const approvedId = await addLoan({ employeeId, status: "approved", installments: [{ seq: 1, due: "2026-06-01" }] });
  const strangerId = randomUUID();
  await insertEmployee({ db, id: strangerId, roleId: BUILTIN_ROLE_IDS.cashier });
  const strangerLoanId = await addLoan({ employeeId: strangerId, installments: [{ seq: 1, due: "2026-06-01" }] });
  const { id } = await calls.create(WEEK);

  await finalizer.finalize(id);

  await expect(readInstallments(advanceId)).resolves.toEqual([{ seq: 1, paid: true, runId: id }]);

  await expect(readInstallments(openLoanId)).resolves.toEqual([
    { seq: 1, paid: true, runId: oldRunId },
    { seq: 2, paid: true, runId: id },
    { seq: 3, paid: false, runId: null },
  ]);

  await expect(readInstallments(doneLoanId)).resolves.toEqual([
    { seq: 1, paid: true, runId: id },
    { seq: 2, paid: true, runId: id },
  ]);

  await expect(readInstallments(approvedId)).resolves.toEqual([{ seq: 1, paid: false, runId: null }]);
  await expect(readInstallments(strangerLoanId)).resolves.toEqual([{ seq: 1, paid: false, runId: null }]);
  await expect(readLoanStatus(advanceId)).resolves.toBe("paid");
  await expect(readLoanStatus(openLoanId)).resolves.toBe("released");
  await expect(readLoanStatus(doneLoanId)).resolves.toBe("paid");
  await expect(readLoanStatus(approvedId)).resolves.toBe("approved");
  await expect(readLoanStatus(strangerLoanId)).resolves.toBe("released");
});

test("a debt that the cap left at 0 is marked all the same", async () => {
  const { db } = seeded;
  await insertSetting({ db, key: "pay.deductionCapPct", value: 0, effectiveFrom: "2026-01-01T00:00:00Z" });
  const employeeId = await addPayEmployee({ db });
  const shortageId = await insertShortage({ db, employeeId, cash: 300 });
  const loanId = await addLoan({ employeeId, installments: [{ seq: 1, due: "2026-06-05" }] });
  const { id } = await calls.create(WEEK);

  const run = await finalizer.finalize(id);

  const runs = await readShortageRuns();
  expect(run.lines[0]).toMatchObject({ deductionsTotal: 0, carriedOver: 400 });
  expect(runs).toEqual({ [shortageId]: id });
  await expect(readInstallments(loanId)).resolves.toEqual([{ seq: 1, paid: true, runId: id }]);
  await expect(readLoanStatus(loanId)).resolves.toBe("paid");
});

test("the lines are computed again before anything is marked", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 100 } });
  const { id } = await calls.create(WEEK);
  const shortageId = await insertShortage({ db, employeeId, cash: 30 });
  await insertPayAdjustment({ db, runId: id, employeeId, amount: 11 });

  const run = await finalizer.finalize(id);

  const runs = await readShortageRuns();
  expect(run.lines).toMatchObject([{ gross: 711, net: 681 }]);
  expect(runs).toEqual({ [shortageId]: id });
});

test("a finalized run does not change when its sources change, and cannot be finalized again", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 100 } });
  await insertShortage({ db, employeeId, cash: 30 });
  const { id } = await calls.create(WEEK);
  const finalized = await finalizer.finalize(id);
  await db.updateTable("pay_plans").set({ base_rate: 900 }).where("employee_id", "=", employeeId).execute();
  await insertPayAdjustment({ db, runId: id, employeeId, amount: 11 });
  const laterShortageId = await insertShortage({ db, employeeId, cash: 5 });

  await expect(calls.finalize(id)).rejects.toMatchObject({
    statusCode: 409,
    body: { code: "payroll.finalized", message: "This pay run is finalized." },
  });

  const read = await calls.get(id);
  const saved = await readRun(id);
  const runs = await readShortageRuns();
  expect(read.lines).toMatchObject([{ base: 700, gross: 700, net: 670, adjustmentsTotal: 0 }]);
  expect(read).toMatchObject({ grossTotal: finalized.grossTotal, deductionsTotal: 30, netTotal: 670, finalizedAt: FINALIZED_NOW });
  expect(saved.finalizedBy).toBe(finalizerId);
  expect(runs[laterShortageId]).toBeNull();
});

test("when a line cannot be computed, nothing is marked and the run stays a draft", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  await insertShortage({ db, employeeId, cash: 30 });
  const { id } = await calls.create(WEEK);
  await db.updateTable("pay_plans").set({ effective_to: "2026-06-06" }).where("employee_id", "=", employeeId).execute();

  await expect(finalizer.finalize(id)).rejects.toMatchObject({ statusCode: 422, body: { code: "reference.not_found" } });

  const saved = await readRun(id);
  const runs = await readShortageRuns();
  expect(saved.status).toBe("draft");
  expect(Object.values(runs)).toEqual([null]);
});

test("a null id and an unknown id are refused", async () => {
  await expect(finalizer.finalize(null)).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field: "id" } } });
  await expect(finalizer.finalize(randomUUID())).rejects.toMatchObject({ statusCode: 404, body: { message: "Pay run not found." } });
});
