import { randomUUID } from "node:crypto";
import type { TLoanMethod, TLoanType } from "@wrs/contract/loan";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { getCurrentDrawer } from "../../../../domain/drawer/getCurrentDrawer.ts";
import { rejectLoan } from "../../../../domain/loan/rejectLoan.ts";
import { releaseLoan } from "../../../../domain/loan/releaseLoan.ts";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertFile } from "../../support/insertFile.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { runRpc } from "../../support/runRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

type TReleaseOptions = { fileId?: string; now?: string; workspace?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const CATEGORY_NAME = "Loans and advances";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let borrowerId: string;
let categoryId: string;
const fileId = randomUUID();
const unknownId = randomUUID();

const addLoan = async ({
  employeeId = borrowerId,
  ...loan
}: {
  employeeId?: string;
  type?: TLoanType;
  principal?: number;
  ratePct?: number;
  method?: TLoanMethod | null;
  termMonths?: number | null;
  status?: "requested" | "approved" | "rejected" | "released" | "paid";
} = {}) => {
  const id = randomUUID();
  await insertLoan({ db: seeded.db, id, employeeId, ...loan });

  return id;
};

const addBorrower = async (firstName: string, lastName: string) => {
  const id = randomUUID();
  await insertEmployee({ db: seeded.db, id, roleId: BUILTIN_ROLE_IDS.rider, firstName, lastName });

  return id;
};

const release = (id: string, { fileId: authorizationFileId = fileId, now = NOW, workspace }: TReleaseOptions = {}) =>
  runHandler({
    db: seeded.db,
    actorId: ownerId,
    workspace,
    now: new Date(now),
    run: (ctx) => releaseLoan(ctx, { id, body: { authorizationFileId } }),
  });

const reject = (id: string) =>
  runHandler({ db: seeded.db, actorId: ownerId, now: new Date(NOW), run: (ctx) => rejectLoan(ctx, { id, body: { reason: "No" } }) });

const readExpenses = () =>
  seeded.db
    .selectFrom("expenses")
    .select([
      "category_id as categoryId",
      "amount",
      "date",
      "paid_by as paidBy",
      "source",
      "drawer_session_id as drawerSessionId",
      "receipt_file_id as receiptFileId",
      "note",
      "consumable_id as consumableId",
      "qty",
      "created_at as createdAt",
    ])
    .execute();

const readInstallments = (loanId: string) =>
  seeded.db
    .selectFrom("installments")
    .select(["loan_id as loanId", "seq", "due", "principal_part as principalPart", "interest_part as interestPart", "paid", "pay_run_id as payRunId"])
    .where("loan_id", "=", loanId)
    .orderBy("seq")
    .execute();

const readDecision = (id: string) =>
  seeded.db
    .selectFrom("loans")
    .select([
      "status",
      "authorization_file_id as authorizationFileId",
      "approved_by as approvedBy",
      "released_at as releasedAt",
      "decided_at as decidedAt",
      "decision_reason as decisionReason",
    ])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

const closeDrawers = async () => {
  await seeded.db.updateTable("drawer_sessions").set({ closed_at: "2026-01-02T00:00:00Z" }).where("closed_at", "is", null).execute();
};

const readLoanRow = (id: string) => seeded.db.selectFrom("loans").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

const UNTOUCHED = { status: "requested", authorizationFileId: null, approvedBy: null, releasedAt: null, decidedAt: null, decisionReason: null };

const expectNothingSaved = async (loanId: string) => {
  const decision = await readDecision(loanId);
  const expenses = await readExpenses();
  const installments = await readInstallments(loanId);
  expect(decision).toEqual(UNTOUCHED);
  expect(expenses).toEqual([]);
  expect(installments).toEqual([]);
};

const setCategory = async (changes: { name?: string; active?: boolean }) => {
  await seeded.db.updateTable("expense_categories").set(changes).where("id", "=", categoryId).execute();
};

const failInserts = async (table: "expenses" | "installments") => {
  const { db } = seeded;
  await sql.raw("create function public.planted_failure() returns trigger language plpgsql as $$ begin raise exception 'planted failure'; end $$").execute(db);
  await sql.raw(`create trigger planted_failure before insert on public.${table} for each row execute function public.planted_failure()`).execute(db);

  onTestFinished(async () => {
    await sql.raw(`drop trigger if exists planted_failure on public.${table}`).execute(db);
    await sql.raw("drop function if exists public.planted_failure()").execute(db);
  });
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  const category = await db.selectFrom("expense_categories").select("id").where("name", "=", CATEGORY_NAME).executeTakeFirstOrThrow();
  categoryId = category.id;
  borrowerId = await addBorrower("Mario", "Cruz");
  await insertFile({ db, id: fileId, uploadedBy: ownerId });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("expenses").execute();
  await setCategory({ name: CATEGORY_NAME, active: true });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("the loan is saved as released by the employee, and returned with the balance and the next payment", async () => {
  const id = await addLoan();

  const loan = await release(id);

  const decision = await readDecision(id);
  const installments = await readInstallments(id);

  expect(decision).toEqual({
    status: "released",
    authorizationFileId: fileId,
    approvedBy: ownerId,
    releasedAt: new Date(NOW),
    decidedAt: new Date(NOW),
    decisionReason: null,
  });

  expect(loan).toMatchObject({
    id,
    status: "released",
    authorizationFileId: fileId,
    approvedById: ownerId,
    approvedByName: "Demo Owner",
    releasedAt: NOW,
    decidedAt: NOW,
    decisionReason: null,
    balance: 900,
    nextInstallment: installments[0],
    preview: { totalInterest: 54, installment: 318 },
  });
});

test("a release changes no other requested loan of the employee", async () => {
  const id = await addLoan();
  const otherId = await addLoan();
  const before = await readLoanRow(otherId);

  await release(id);

  const after = await readLoanRow(otherId);
  const installments = await readInstallments(otherId);
  expect(after).toEqual(before);
  expect(installments).toEqual([]);
});

test.each<{ type: TLoanType; note: string }>([
  { type: "loan", note: "Loan — Mario Cruz" },
  { type: "advance", note: "Advance — Mario Cruz" },
])("a released $type is one expense of the owner, noted $note, on the Manila day", async ({ type, note }) => {
  const id = await addLoan({ type, principal: 1234 });
  const now = "2026-06-29T16:00:00.000Z";

  await release(id, { now });

  const expenses = await readExpenses();

  expect(expenses).toEqual([
    {
      categoryId,
      amount: 1234,
      date: "2026-06-30",
      paidBy: ownerId,
      source: "owner",
      drawerSessionId: null,
      receiptFileId: null,
      note,
      consumableId: null,
      qty: null,
      createdAt: new Date(now),
    },
  ]);
});

test("a release from the cashier workspace is paid by the owner and leaves the open drawer as it was", async () => {
  const { db } = seeded;
  await closeDrawers();
  await insertDrawerSession({ db, id: randomUUID(), cashierId: ownerId, openingCash: 5000 });
  const readDrawer = () => runHandler({ db, actorId: ownerId, workspace: "cashier", run: (ctx) => getCurrentDrawer(ctx) });
  const before = await readDrawer();
  const id = await addLoan();

  await release(id, { workspace: "cashier" });

  const after = await readDrawer();
  const expenses = await readExpenses();
  expect(expenses).toMatchObject([{ source: "owner", drawerSessionId: null }]);
  expect(before?.breakdown.expected).toBe(5000);
  expect(after?.breakdown.expected).toBe(5000);
});

test("a release from the cashier workspace needs no open drawer", async () => {
  await closeDrawers();
  const id = await addLoan();

  const loan = await release(id, { workspace: "cashier" });

  const expenses = await readExpenses();
  expect(loan.status).toBe("released");
  expect(expenses).toMatchObject([{ source: "owner", drawerSessionId: null, paidBy: ownerId }]);
});

test("payroll.manage is enough, also without any expense permission", async () => {
  const { db } = seeded;
  const washerId = await readEmployeeId({ db, username: "washer" });

  await db
    .insertInto("employee_permission_overrides")
    .values(["payroll.manage", "inventory.view"].map((permission) => ({ employee_id: washerId, permission, effect: "grant" })))
    .execute();

  const id = await addLoan();

  await runRpc({ db, fn: "release_loan", rawArgs: { id, body: { authorizationFileId: fileId } }, actorId: washerId, now: new Date(NOW) });

  const expenses = await readExpenses();
  expect(expenses).toMatchObject([{ paidBy: washerId, source: "owner" }]);
});

test.each<{
  releasedAt: string;
  type?: TLoanType;
  principal: number;
  ratePct: number;
  method: TLoanMethod | null;
  termMonths: number | null;
  rows: readonly (readonly [string, number, number])[];
}>([
  {
    releasedAt: "2028-01-31T04:00:00Z",
    principal: 101,
    ratePct: 2.5,
    method: "flat",
    termMonths: 3,
    rows: [
      ["2028-02-29", 33, 3],
      ["2028-03-31", 33, 3],
      ["2028-04-30", 35, 3],
    ],
  },
  {
    releasedAt: "2026-01-31T04:00:00Z",
    principal: 1875,
    ratePct: 9.04,
    method: "diminishing",
    termMonths: 3,
    rows: [
      ["2026-02-28", 625, 170],
      ["2026-03-31", 625, 113],
      ["2026-04-30", 625, 57],
    ],
  },
  { releasedAt: "2026-06-29T15:59:59.999Z", principal: 900, ratePct: 2, method: "flat", termMonths: 1, rows: [["2026-07-29", 900, 18]] },
  { releasedAt: "2026-06-29T16:00:00.000Z", principal: 900, ratePct: 2, method: "flat", termMonths: 1, rows: [["2026-07-30", 900, 18]] },
  {
    releasedAt: "2026-11-30T15:59:59.999Z",
    principal: 900,
    ratePct: 2,
    method: "flat",
    termMonths: 3,
    rows: [
      ["2026-12-30", 300, 18],
      ["2027-01-30", 300, 18],
      ["2027-02-28", 300, 18],
    ],
  },
  { releasedAt: "2026-03-30T16:00:00.000Z", principal: 900, ratePct: 2, method: "flat", termMonths: 1, rows: [["2026-04-30", 900, 18]] },
  {
    releasedAt: "2026-06-29T16:00:00.000Z",
    type: "advance",
    principal: 1000,
    ratePct: 0,
    method: null,
    termMonths: null,
    rows: [["2026-06-30", 1000, 0]],
  },
])("a release at $releasedAt with method $method over $termMonths months saves its payments", async ({ releasedAt, rows, ...terms }) => {
  const id = await addLoan(terms);

  await release(id, { now: releasedAt });

  const installments = await readInstallments(id);

  expect(installments).toEqual(
    rows.map(([due, principalPart, interestPart], index) => ({
      loanId: id,
      seq: index + 1,
      due,
      principalPart,
      interestPart,
      paid: false,
      payRunId: null,
    }))
  );
});

test.each<{ type: TLoanType; label: string; nameLength: number }>([
  { type: "loan", label: "Loan", nameLength: 248 },
  { type: "advance", label: "Advance", nameLength: 245 },
])("the note of a $type takes a name of $nameLength characters and no more", async ({ type, label, nameLength }) => {
  const fittingName = "b".repeat(nameLength - 2);
  const fittingId = await addLoan({ type, employeeId: await addBorrower("A", fittingName) });
  const longId = await addLoan({ type, employeeId: await addBorrower("A", `${fittingName}b`) });

  await expect(release(longId)).rejects.toMatchObject({ statusCode: 400, body: { code: "validation", details: { field: "note" } } });
  await expectNothingSaved(longId);

  await release(fittingId);

  const [expense] = await readExpenses();
  expect(expense?.note).toBe(`${label} — A ${fittingName}`);
  expect(expense?.note).toHaveLength(255);
});

test.each([
  { state: "in capitals", changes: { name: "LOANS AND ADVANCES" } },
  { state: "not active", changes: { active: false } },
])("the category is found by name when it is $state", async ({ changes }) => {
  await setCategory(changes);
  const id = await addLoan();

  await release(id);

  const expenses = await readExpenses();
  expect(expenses).toMatchObject([{ categoryId }]);
});

test("without the category nothing is saved", async () => {
  await setCategory({ name: "Loans" });
  const id = await addLoan();

  await expect(release(id)).rejects.toMatchObject({
    statusCode: 422,
    body: { code: "reference.not_found", message: 'The "Loans and advances" expense category is missing.', details: { field: "categoryId" } },
  });

  await expectNothingSaved(id);
});

test("the loan is checked first, then its status, then the file, then the category", async () => {
  await setCategory({ name: "Loans" });
  const requestedId = await addLoan();
  const decidedId = await addLoan({ status: "rejected" });

  await expect(release(unknownId, { fileId: unknownId })).rejects.toMatchObject({ statusCode: 404, body: { message: "Loan not found." } });

  await expect(release(decidedId, { fileId: unknownId })).rejects.toMatchObject({
    statusCode: 409,
    body: { code: "approval.not_pending", details: { status: "rejected" } },
  });

  await expect(release(requestedId, { fileId: unknownId })).rejects.toMatchObject({
    statusCode: 422,
    body: {
      code: "loan.authorization_required",
      message: "Attach the signed IOU photo before releasing.",
      details: { field: "authorizationFileId" },
    },
  });

  await expect(release(requestedId)).rejects.toMatchObject({ statusCode: 422, body: { code: "reference.not_found" } });
});

test.each(["expenses", "installments"] as const)("when the insert into %s fails, nothing of the release stays", async (table) => {
  const id = await addLoan();
  await failInserts(table);

  await expect(release(id)).rejects.toMatchObject({ message: "planted failure" });

  await expectNothingSaved(id);
});

test.each([
  { first: "release", second: "release", status: "released", loser: "released", expenses: 1, installments: 3 },
  { first: "release", second: "reject", status: "released", loser: "released", expenses: 1, installments: 3 },
  { first: "reject", second: "release", status: "rejected", loser: "rejected", expenses: 0, installments: 0 },
] as const)("a $first and then a $second at once: only the first wins", async ({ first, second, status, loser, expenses, installments }) => {
  const { db } = seeded;
  const id = await addLoan();
  const held = await holdTransaction(db);
  await held.selectFrom("loans").select("id").where("id", "=", id).forUpdate().execute();
  const calls = { release: () => release(id), reject: () => reject(id) };

  const attempt = async (call: "release" | "reject") => {
    try {
      await calls[call]();

      return "done";
    } catch (error) {
      if (error instanceof DomainError) {
        return error.body;
      }

      throw error;
    }
  };

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => attempt(first), second: () => attempt(second) });

  const decision = await readDecision(id);
  const savedExpenses = await readExpenses();
  const savedInstallments = await readInstallments(id);
  expect(areWaiting).toEqual([true, true]);
  expect(responses).toMatchObject(["done", { code: "approval.not_pending", details: { status: loser } }]);
  expect(decision.status).toBe(status);
  expect(savedExpenses).toHaveLength(expenses);
  expect(savedInstallments).toHaveLength(installments);
});
