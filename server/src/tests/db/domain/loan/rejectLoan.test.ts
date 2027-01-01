import type { TLoanStatus } from "@wrs/contract/loan";
import { afterAll, beforeAll, expect, test } from "vitest";
import { rejectLoan } from "../../../../domain/loan/rejectLoan.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const NOW = new Date("2026-06-15T04:00:00Z");

const toLoanId = (n: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f00000266${n.toString().padStart(2, "0")}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const reject = (id: string, reason = "No") =>
  runHandler({ db: seeded.db, actorId: ownerId, now: NOW, run: (ctx) => rejectLoan(ctx, { id, body: { reason } }) });

const readDecision = (id: string) =>
  seeded.db
    .selectFrom("loans")
    .select(["status", "decision_reason as reason", "approved_by as approvedBy", "decided_at as decidedAt", "released_at as releasedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the trimmed reason, the employee and the time are saved", async () => {
  const id = toLoanId(1);
  await insertLoan({ db: seeded.db, id, employeeId: ownerId });

  const loan = await runRpc({ db: seeded.db, fn: "reject_loan", rawArgs: { id, body: { reason: "  Too soon  " } }, actorId: ownerId, now: NOW });

  const saved = await readDecision(id);
  expect(saved).toEqual({ status: "rejected", reason: "Too soon", approvedBy: ownerId, decidedAt: NOW, releasedAt: null });
  expect(loan).toMatchObject({ status: "rejected", approvedByName: "Demo Owner", decidedAt: NOW.toISOString(), releasedAt: null });
});

test("a rejection changes no other requested loan of the employee", async () => {
  const { db } = seeded;
  const id = toLoanId(3);
  const otherId = toLoanId(4);
  await insertLoan({ db, id, employeeId: ownerId });
  await insertLoan({ db, id: otherId, employeeId: ownerId });
  const readRow = () => db.selectFrom("loans").selectAll().where("id", "=", otherId).executeTakeFirstOrThrow();
  const before = await readRow();

  await reject(id);

  const after = await readRow();
  expect(after).toEqual(before);
});

test.each<{ status: TLoanStatus; n: number }>([
  { status: "approved", n: 11 },
  { status: "rejected", n: 12 },
  { status: "released", n: 13 },
  { status: "paid", n: 14 },
])("a loan that is $status cannot be rejected", async ({ status, n }) => {
  const id = toLoanId(n);
  await insertLoan({ db: seeded.db, id, employeeId: ownerId, status });

  await expect(reject(id)).rejects.toMatchObject({ statusCode: 409, body: { code: "approval.not_pending", details: { status } } });
});

test("an unknown loan is not found", async () => {
  await expect(reject(toLoanId(99))).rejects.toMatchObject({ statusCode: 404, body: { message: "Loan not found." } });
});

test("of two rejects at once only one wins", async () => {
  const { db } = seeded;
  const id = toLoanId(2);
  await insertLoan({ db, id, employeeId: ownerId });
  const held = await holdTransaction(db);
  await held.selectFrom("loans").select("id").where("id", "=", id).forUpdate().execute();

  const attempt = async (reason: string) => {
    try {
      await reject(id, reason);

      return reason;
    } catch (error) {
      if (error instanceof DomainError) {
        return error.body.code;
      }

      throw error;
    }
  };

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => attempt("First"), second: () => attempt("Second") });

  const saved = await readDecision(id);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toContain("approval.not_pending");
  expect(responses).toContain(saved.reason);
});
