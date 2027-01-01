import type { TLoanMethod } from "@wrs/contract/loan";
import { afterAll, beforeAll, expect, test } from "vitest";
import { readLoan } from "../../../../domain/loan/readLoan.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const toLoanId = (n: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f00000262${n.toString().padStart(2, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const read = (id: string) => seeded.db.transaction().execute((trx) => readLoan(trx, id));

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the balance leaves out paid parts only, and the next payment is the first unpaid one", async () => {
  const { db } = seeded;
  const id = toLoanId(1);
  const otherId = toLoanId(2);
  await insertLoan({ db, id, employeeId: ownerId, principal: 1000, termMonths: 4 });
  await insertLoan({ db, id: otherId, employeeId: ownerId });
  await insertInstallment({ db, loanId: otherId, seq: 1, principalPart: 500, paid: true });
  await insertInstallment({ db, loanId: id, seq: 4, principalPart: 400 });
  await insertInstallment({ db, loanId: id, seq: 3, principalPart: 300, paid: true });
  await insertInstallment({ db, loanId: id, seq: 2, principalPart: 200, interestPart: 20, due: "2026-08-01" });
  await insertInstallment({ db, loanId: id, seq: 1, principalPart: 100, paid: true });

  const loan = await read(id);

  expect(loan.balance).toBe(600);

  expect(loan.nextInstallment).toEqual({
    loanId: id,
    seq: 2,
    due: "2026-08-01",
    principalPart: 200,
    interestPart: 20,
    paid: false,
    payRunId: null,
  });
});

test("a loan with every part paid has no next payment", async () => {
  const { db } = seeded;
  const id = toLoanId(3);
  await insertLoan({ db, id, employeeId: ownerId, principal: 100, termMonths: 1 });
  await insertInstallment({ db, loanId: id, seq: 1, principalPart: 100, paid: true });

  const loan = await read(id);

  expect(loan).toMatchObject({ balance: 0, nextInstallment: null, employeeName: "Demo Owner", approvedByName: null, releasedAt: null });
});

test.each<{
  n: number;
  principal: number;
  ratePct: number;
  method: TLoanMethod | null;
  termMonths: number | null;
  totalInterest: number;
  installment: number;
}>([
  { n: 11, principal: 101, ratePct: 2.5, method: "flat", termMonths: 3, totalInterest: 9, installment: 37 },
  { n: 12, principal: 101, ratePct: 0, method: "flat", termMonths: 2, totalInterest: 0, installment: 51 },
  { n: 13, principal: 5, ratePct: 2, method: "flat", termMonths: 6, totalInterest: 0, installment: 1 },
  { n: 14, principal: 2_147_483_647, ratePct: 1.25, method: "flat", termMonths: 12, totalInterest: 322_122_552, installment: 205_800_517 },
  { n: 15, principal: 700, ratePct: 0, method: null, termMonths: null, totalInterest: 0, installment: 700 },
])("$principal at $ratePct percent shows interest $totalInterest and payments of $installment", async ({ n, totalInterest, installment, ...terms }) => {
  const id = toLoanId(n);
  await insertLoan({ db: seeded.db, id, employeeId: ownerId, ...terms });

  const loan = await read(id);

  expect(loan).toMatchObject({ preview: { totalInterest, installment }, balance: terms.principal, nextInstallment: null });
});

test("an unknown loan is not found", async () => {
  await expect(read(toLoanId(99))).rejects.toMatchObject({ statusCode: 404, body: { code: "not_found", message: "Loan not found." } });
});
