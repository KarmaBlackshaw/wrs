import { randomUUID } from "node:crypto";
import type { TPayFrequency } from "@wrs/contract/employee";
import type { TLoanStatus } from "@wrs/contract/loan";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readFigures } from "../../support/readFigures.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";

const LOW_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027501";
const HIGH_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027502";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let employeeId: string;
let otherId: string;

const readDebts = async (runId?: string) => {
  const { debts } = await readFigures({ db: seeded.db, employeeId, runId });

  return debts;
};

const addLoan = async ({
  id = randomUUID(),
  borrowerId = employeeId,
  type = "loan",
  status = "released",
}: { id?: string; borrowerId?: string; type?: "loan" | "advance"; status?: TLoanStatus } = {}) => {
  await insertLoan({ db: seeded.db, id, employeeId: borrowerId, type, status });

  return id;
};

const addInstallment = (options: Omit<Parameters<typeof insertInstallment>[0], "db">) => insertInstallment({ db: seeded.db, ...options });

const addCarried = async ({
  periodEnd,
  carriedOver,
  id,
  status = "finalized",
  frequency,
  borrowerId = employeeId,
}: {
  periodEnd: string;
  carriedOver: number;
  id?: string;
  status?: "draft" | "finalized";
  frequency?: TPayFrequency;
  borrowerId?: string;
}) => {
  const runId = await insertPayRun({ db: seeded.db, id, frequency, periodStart: "2026-05-01", periodEnd, status });
  await insertPayLine({ db: seeded.db, runId, employeeId: borrowerId, carriedOver });
};

const carryOver = (amount: number) => ({ kind: "carry_over", amount, refId: null, note: "From previous run" });

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
  employeeId = await addPayEmployee({ db: seeded.db });
  otherId = await addPayEmployee({ db: seeded.db });
});

afterAll(async () => {
  await seeded.db.destroy();
});

describe("the amount carried over", () => {
  test("is that of the finalized run that ended last before the period", async () => {
    await addCarried({ periodEnd: "2026-05-17", carriedOver: 111 });
    await addCarried({ periodEnd: "2026-05-31", carriedOver: 222 });
    await addCarried({ periodEnd: "2026-05-24", carriedOver: 333 });

    const debts = await readDebts();

    expect(debts).toEqual([carryOver(222)]);
  });

  test("is that of the run that ended last, also when it has another frequency", async () => {
    await addCarried({ periodEnd: "2026-05-24", carriedOver: 111 });
    await addCarried({ periodEnd: "2026-05-31", carriedOver: 222, frequency: "monthly" });

    const debts = await readDebts();

    expect(debts).toEqual([carryOver(222)]);
  });

  test("is that of the higher run id, of two runs that ended on one day", async () => {
    await addCarried({ id: HIGH_ID, periodEnd: "2026-05-31", carriedOver: 444 });
    await addCarried({ id: LOW_ID, periodEnd: "2026-05-31", carriedOver: 555 });

    const debts = await readDebts();

    expect(debts).toEqual([carryOver(444)]);
  });

  test("is nothing when the last run carried 0, also with an older amount", async () => {
    await addCarried({ periodEnd: "2026-05-24", carriedOver: 666 });
    await addCarried({ periodEnd: "2026-05-31", carriedOver: 0 });

    const debts = await readDebts();

    expect(debts).toEqual([]);
  });

  test("does not come from a draft, a run that ends in the period, or another employee", async () => {
    await addCarried({ periodEnd: "2026-05-24", carriedOver: 777 });
    await addCarried({ periodEnd: "2026-05-31", carriedOver: 100, status: "draft" });
    await addCarried({ periodEnd: "2026-06-01", carriedOver: 200 });
    await addCarried({ periodEnd: "2026-05-31", carriedOver: 300, borrowerId: otherId });

    const debts = await readDebts();

    expect(debts).toEqual([carryOver(777)]);
  });
});

describe("the installments", () => {
  test("are the unpaid ones of released loans of the employee that are due by the last day", async () => {
    const loanId = await addLoan();
    await addInstallment({ loanId, seq: 1, principalPart: 900, due: "2026-04-07", paid: true });
    await addInstallment({ loanId, seq: 2, principalPart: 1000, interestPart: 30, due: "2026-05-07" });
    await addInstallment({ loanId, seq: 3, principalPart: 2000, interestPart: 40, due: "2026-06-07" });
    await addInstallment({ loanId, seq: 4, principalPart: 3000, due: "2026-06-08" });

    const closedStatuses: TLoanStatus[] = ["requested", "approved", "rejected", "paid"];

    for (const status of closedStatuses) {
      const id = await addLoan({ status });
      await addInstallment({ loanId: id, seq: 1, principalPart: 5000, due: "2026-06-01" });
    }

    const strangerLoanId = await addLoan({ borrowerId: otherId });
    await addInstallment({ loanId: strangerLoanId, seq: 1, principalPart: 6000, due: "2026-06-01" });

    const debts = await readDebts();

    expect(debts).toEqual([
      { kind: "loan", amount: 1030, refId: loanId, note: "Installment 2 of 4" },
      { kind: "loan", amount: 2040, refId: loanId, note: "Installment 3 of 4" },
    ]);
  });

  test("list advances first, then loans, each by due date, loan id and number", async () => {
    const lowLoanId = await addLoan({ id: LOW_ID });
    const highLoanId = await addLoan({ id: HIGH_ID });
    await addInstallment({ loanId: highLoanId, seq: 1, principalPart: 1, due: "2026-06-03" });
    await addInstallment({ loanId: lowLoanId, seq: 2, principalPart: 2, due: "2026-06-03" });
    await addInstallment({ loanId: lowLoanId, seq: 1, principalPart: 3, due: "2026-06-03" });
    await addInstallment({ loanId: highLoanId, seq: 2, principalPart: 4, due: "2026-06-01" });
    const lowAdvanceId = await addLoan({ id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000027503", type: "advance" });
    const highAdvanceId = await addLoan({ id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000027504", type: "advance" });
    const firstAdvanceId = await addLoan({ id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000027505", type: "advance" });
    await addInstallment({ loanId: highAdvanceId, seq: 1, principalPart: 5, due: "2026-06-05" });
    await addInstallment({ loanId: lowAdvanceId, seq: 1, principalPart: 6, interestPart: 10, due: "2026-06-05" });
    await addInstallment({ loanId: firstAdvanceId, seq: 1, principalPart: 7, due: "2026-06-04" });

    const debts = await readDebts();

    expect(debts.map(({ kind, refId, amount }) => [kind, refId, amount])).toEqual([
      ["advance", firstAdvanceId, 7],
      ["advance", lowAdvanceId, 16],
      ["advance", highAdvanceId, 5],
      ["loan", highLoanId, 4],
      ["loan", lowLoanId, 3],
      ["loan", lowLoanId, 2],
      ["loan", highLoanId, 1],
    ]);

    expect(debts[0]?.note).toBe("Advance");
  });
});

describe("the shortages", () => {
  test("are the ones of the employee that are not taken, dismissed or excluded from this run", async () => {
    const { db } = seeded;
    const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
    const oldRunId = await insertPayRun({ db, periodStart: "2026-05-25", periodEnd: "2026-05-31", status: "finalized" });
    const openId = await insertShortage({ db, employeeId, cash: 100, containers: 7, createdAt: "2026-06-01T04:00:00Z" });
    const elsewhereId = await insertShortage({ db, employeeId, cash: 0, containers: 2, excludedRunId: oldRunId, createdAt: "2026-06-03T04:00:00Z" });
    await insertShortage({ db, employeeId, cash: 200, excludedRunId: runId });
    await insertShortage({ db, employeeId, cash: 300, deductedRunId: oldRunId });
    await insertShortage({ db, employeeId, cash: 400, dismissedAt: "2026-06-03T00:00:00Z" });
    await insertShortage({ db, employeeId: otherId, cash: 500 });

    const debts = await readDebts(runId);

    expect(debts).toEqual([
      { kind: "shortage", amount: 100, refId: openId, note: "Trip · 1 Jun" },
      { kind: "shortage", amount: 0, refId: elsewhereId, note: "Trip · 3 Jun" },
    ]);
  });

  test("include one made after the period", async () => {
    const shortageId = await insertShortage({ db: seeded.db, employeeId, cash: 5, createdAt: "2026-06-20T04:00:00Z" });

    const debts = await readDebts();

    expect(debts).toEqual([{ kind: "shortage", amount: 5, refId: shortageId, note: "Trip · 20 Jun" }]);
  });

  test("are listed by the time they were made, then their id", async () => {
    const { db } = seeded;
    await insertShortage({ db, id: HIGH_ID, employeeId, cash: 2, createdAt: "2026-06-02T04:00:00Z" });
    await insertShortage({ db, id: LOW_ID, employeeId, cash: 1, createdAt: "2026-06-02T04:00:00Z" });
    await insertShortage({ db, id: "ffffffff-0b0d-4c1e-9d3a-5f0000027599", employeeId, cash: 3, createdAt: "2026-06-01T04:00:00Z" });

    const debts = await readDebts();

    expect(debts.map(({ amount }) => amount)).toEqual([3, 1, 2]);
  });

  test("are noted with their source and their day at the station", async () => {
    const { db } = seeded;

    const days = [
      "2025-01-15",
      "2025-02-15",
      "2025-03-15",
      "2025-04-15",
      "2025-05-15",
      "2025-06-15",
      "2025-07-15",
      "2025-08-15",
      "2025-09-15",
      "2025-10-15",
      "2025-11-15",
      "2025-12-15",
    ];

    for (const day of days) {
      await insertShortage({ db, employeeId, cash: 1, createdAt: `${day}T04:00:00Z` });
    }

    await insertShortage({ db, employeeId, cash: 1, source: "drawer", createdAt: "2026-05-31T15:59:59.999Z" });
    await insertShortage({ db, employeeId, cash: 1, source: "drawer", createdAt: "2026-05-31T16:00:00.000Z" });

    const debts = await readDebts();

    expect(debts.map(({ note }) => note)).toEqual([
      "Trip · 15 Jan",
      "Trip · 15 Feb",
      "Trip · 15 Mar",
      "Trip · 15 Apr",
      "Trip · 15 May",
      "Trip · 15 Jun",
      "Trip · 15 Jul",
      "Trip · 15 Aug",
      "Trip · 15 Sept",
      "Trip · 15 Oct",
      "Trip · 15 Nov",
      "Trip · 15 Dec",
      "Drawer · 31 May",
      "Drawer · 1 Jun",
    ]);
  });
});

test("the carried amount comes first, then advances, loans and shortages", async () => {
  const { db } = seeded;
  await insertShortage({ db, employeeId, cash: 4 });
  const loanId = await addLoan();
  await addInstallment({ loanId, seq: 1, principalPart: 3, due: "2026-05-01" });
  const advanceId = await addLoan({ type: "advance" });
  await addInstallment({ loanId: advanceId, seq: 1, principalPart: 2, due: "2026-06-05" });
  await addCarried({ periodEnd: "2026-05-31", carriedOver: 1 });

  const debts = await readDebts();

  expect(debts.map(({ kind, amount }) => [kind, amount])).toEqual([
    ["carry_over", 1],
    ["advance", 2],
    ["loan", 3],
    ["shortage", 4],
  ]);
});
