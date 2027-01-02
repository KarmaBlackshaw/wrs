import { randomUUID } from "node:crypto";
import type { TPayRunCreate } from "@wrs/contract/payroll";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { releaseLoan } from "../../../../domain/loan/releaseLoan.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { holdAdvisoryKey } from "../../support/holdAdvisoryKey.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayPlan } from "../../support/insertPayPlan.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { toPayRunCalls } from "../../support/toPayRunCalls.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const NOW = "2026-06-05T04:00:00.000Z";
const WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-01", periodEnd: "2026-06-07" };
const NEXT_WEEK: TPayRunCreate = { frequency: "weekly", periodStart: "2026-06-08", periodEnd: "2026-06-14" };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let calls: ReturnType<typeof toPayRunCalls>;

const attempt = async (call: () => Promise<unknown>) => {
  try {
    await call();

    return "done";
  } catch (error) {
    if (error instanceof DomainError) {
      return error.body;
    }

    throw error;
  }
};

const addDebtor = async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 1000 } });
  const shortageId = await insertShortage({ db, employeeId, cash: 30 });
  const loanId = randomUUID();
  await insertLoan({ db, id: loanId, employeeId, type: "advance", method: null, termMonths: null, status: "released" });
  await insertInstallment({ db, loanId, seq: 1, principalPart: 20, due: "2026-06-05" });

  return { employeeId, shortageId, loanId };
};

const holdShortage = async (shortageId: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("shortages").select("id").where("id", "=", shortageId).forUpdate().execute();

  return held;
};

const readRuns = () => seeded.db.selectFrom("pay_runs").select(["id", "status", "frequency", "period_start as periodStart"]).orderBy("period_start").execute();

const readMarks = async ({ shortageId, loanId }: { shortageId: string; loanId: string }) => {
  const { db } = seeded;

  const shortage = await db
    .selectFrom("shortages")
    .select(["deducted_run_id as runId", "dismissed_at as dismissedAt"])
    .where("id", "=", shortageId)
    .executeTakeFirstOrThrow();
  const installments = await db.selectFrom("installments").select(["paid", "pay_run_id as runId"]).where("loan_id", "=", loanId).execute();

  return { shortage, installments };
};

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

const holdCreationKey = async () => {
  const { db } = seeded;
  const { rows } = await sql<{ key: number }>`select hashtext('app.create_pay_run') as key`.execute(db);
  const [{ key } = { key: 0 }] = rows;

  return holdAdvisoryKey({ db, key });
};

test("a period that starts after its end is refused without waiting for the creation key", async () => {
  const held = await holdCreationKey();
  const create = startTracked(() => attempt(() => calls.create({ ...WEEK, periodStart: "2026-06-08" })));

  const isWaiting = await waitForLockWait({ db: seeded.db, isSettled: create.isSettled });

  await held.commit().execute();
  const response = await create.result;
  expect(isWaiting).toBe(false);
  expect(response).toMatchObject({ code: "validation", details: { field: "periodEnd" } });
});

test("a create waits for the creation key, before it looks for other runs", async () => {
  const { db } = seeded;
  const held = await holdCreationKey();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.create(WEEK)),
    second: () => attempt(() => calls.create(WEEK)),
  });

  const runs = await readRuns();
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toMatchObject(["done", { code: "payroll.overlap", message: "This period overlaps another pay run." }]);
  expect(runs).toHaveLength(1);
});

test.each([
  { name: "the same period is refused as an overlap", next: WEEK, response: { message: "This period overlaps another pay run." }, runs: 1 },
  { name: "the next period is made once the draft is finalized", next: NEXT_WEEK, response: "done", runs: 2 },
])("a create during a finalize waits: $name", async ({ next, response, runs }) => {
  const { db } = seeded;
  const { shortageId } = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdShortage(shortageId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.finalize(id)),
    second: () => attempt(() => calls.create(next)),
  });

  const saved = await readRuns();
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toMatchObject(["done", response]);
  expect(saved).toHaveLength(runs);
});

test("a finalize that waits for a shortage has not locked the loan or its installments yet", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdShortage(debtor.shortageId);
  const finalize = startTracked(() => calls.finalize(id));
  const isWaiting = await waitForLockWait({ db, isSettled: finalize.isSettled });

  const freeLoans = await db.selectFrom("loans").select("id").where("id", "=", debtor.loanId).forUpdate().skipLocked().execute();
  const freeInstallments = await db.selectFrom("installments").select("seq").where("loan_id", "=", debtor.loanId).forUpdate().skipLocked().execute();

  await held.commit().execute();
  await finalize.result;
  expect(isWaiting).toBe(true);
  expect(freeLoans).toEqual([{ id: debtor.loanId }]);
  expect(freeInstallments).toEqual([{ seq: 1 }]);
});

test("of two finalizes of one run the second waits and is refused", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdShortage(debtor.shortageId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.finalize(id)),
    second: () => attempt(() => calls.finalize(id)),
  });

  const marks = await readMarks(debtor);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toMatchObject(["done", { code: "payroll.finalized" }]);
  expect(marks).toEqual({ shortage: { runId: id, dismissedAt: null }, installments: [{ paid: true, runId: id }] });
});

test("a recompute during a finalize waits and is refused", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdShortage(debtor.shortageId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.finalize(id)),
    second: () => attempt(() => calls.recompute(id)),
  });

  const saved = await db.selectFrom("pay_lines").select("net").execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toMatchObject(["done", { code: "payroll.finalized" }]);
  expect(saved).toEqual([{ net: 6950 }]);
});

test("a finalize during a recompute waits for it", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdTransaction(db);
  await held.selectFrom("pay_lines").select("run_id").where("run_id", "=", id).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.recompute(id)),
    second: () => attempt(() => calls.finalize(id)),
  });

  const runs = await readRuns();
  const marks = await readMarks(debtor);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);
  expect(runs).toMatchObject([{ status: "finalized" }]);
  expect(marks.shortage.runId).toBe(id);
});

test("two runs that hold the same shortage and installment both finalize, and the rows keep the first", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  await db.updateTable("pay_plans").set({ effective_to: "2026-06-07" }).where("employee_id", "=", debtor.employeeId).execute();
  await insertPayPlan({ db, employeeId: debtor.employeeId, frequency: "monthly", rateBasis: "per_period", baseRate: 9000, effectiveFrom: "2026-06-08" });
  const weekly = await calls.create(WEEK);
  const monthly = await calls.create({ frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
  const held = await holdShortage(debtor.shortageId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => attempt(() => calls.finalize(weekly.id)),
    second: () => attempt(() => calls.finalize(monthly.id)),
  });

  const marks = await readMarks(debtor);
  const lines = await db.selectFrom("pay_lines").select(["run_id as runId", "deductions"]).execute();
  const amounts = lines.map(({ deductions }) => deductions);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toEqual(["done", "done"]);

  expect(amounts).toMatchObject([
    [{ amount: 20 }, { amount: 30 }],
    [{ amount: 20 }, { amount: 30 }],
  ]);

  expect(marks).toEqual({ shortage: { runId: weekly.id, dismissedAt: null }, installments: [{ paid: true, runId: weekly.id }] });
});

test("a loan released during a finalize does not wait, and its payment stays unpaid", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const requestedId = randomUUID();
  await insertLoan({ db, id: requestedId, employeeId: debtor.employeeId, type: "advance", method: null, termMonths: null });
  const fileId = randomUUID();
  await insertFile({ db, id: fileId, uploadedBy: ownerId });
  const held = await holdShortage(debtor.shortageId);
  const finalize = startTracked(() => calls.finalize(id));
  const isFinalizeWaiting = await waitForLockWait({ db, isSettled: finalize.isSettled });

  const released = await runHandler({
    db,
    actorId: ownerId,
    now: new Date(NOW),
    run: (ctx) => releaseLoan(ctx, { id: requestedId, body: { authorizationFileId: fileId } }),
  });

  const isStillOpen = !finalize.isSettled();
  await held.commit().execute();
  await finalize.result;
  const marks = await readMarks({ shortageId: debtor.shortageId, loanId: requestedId });
  expect([isFinalizeWaiting, isStillOpen]).toEqual([true, true]);
  expect(released.status).toBe("released");
  expect(marks.installments).toEqual([{ paid: false, runId: null }]);
});

test("a shortage dismissed during a finalize is waited for and marked all the same", async () => {
  const { db } = seeded;
  const debtor = await addDebtor();
  const { id } = await calls.create(WEEK);
  const held = await holdTransaction(db);
  await held.updateTable("shortages").set({ dismissed_at: "2026-06-05T03:00:00Z" }).where("id", "=", debtor.shortageId).execute();
  const finalize = startTracked(() => calls.finalize(id));

  const isWaiting = await waitForLockWait({ db, isSettled: finalize.isSettled });

  await held.commit().execute();
  await finalize.result;
  const marks = await readMarks(debtor);
  expect(isWaiting).toBe(true);
  expect(marks.shortage).toEqual({ runId: id, dismissedAt: new Date("2026-06-05T03:00:00Z") });
});
