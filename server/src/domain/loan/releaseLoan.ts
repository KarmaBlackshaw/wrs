import { expenseCreateSchema } from "@wrs/contract/expense";
import type { TLoanReleaseBody } from "@wrs/contract/loan";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";
import { toBodyReader } from "../../lib/validation/toBodyReader.ts";
import { recordExpense } from "../expense/recordExpense.ts";
import { lockRequestedLoan } from "./lockRequestedLoan.ts";
import { readLoan } from "./readLoan.ts";
import { selectDatedSchedule } from "./selectDatedSchedule.ts";

const CATEGORY_NAME = "Loans and advances";

export const releaseLoan = async (ctx: TCtx, { id, body }: { id: string | null; body: TLoanReleaseBody }) => {
  const { trx, actor, now } = ctx;
  const loanId = await lockRequestedLoan(trx, id);
  const file = await trx.selectFrom("files").select("id").where("id", "=", body.authorizationFileId).executeTakeFirst();

  if (!file) {
    throw new DomainError({
      statusCode: 422,
      code: "loan.authorization_required",
      message: "Attach the signed IOU photo before releasing.",
      details: { field: "authorizationFileId" },
    });
  }

  const category = await trx
    .selectFrom("expense_categories")
    .select("id")
    .where(sql<string>`lower(name)`, "=", sql<string>`lower(${CATEGORY_NAME})`)
    .executeTakeFirst();

  if (!category) {
    throw referenceNotFound({ message: `The "${CATEGORY_NAME}" expense category is missing.`, field: "categoryId" });
  }

  await trx
    .updateTable("loans")
    .set({ status: "released", authorization_file_id: body.authorizationFileId, approved_by: actor.id, released_at: now, decided_at: now })
    .where("id", "=", loanId)
    .execute();

  const loan = await readLoan(trx, loanId);
  const label = loan.type === "advance" ? "Advance" : "Loan";
  const readBody = toBodyReader({ body: { categoryId: category.id, amount: loan.principal, note: `${label} — ${loan.employeeName}` } });
  await recordExpense(ctx, { body: readBody(expenseCreateSchema) });

  await trx
    .insertInto("installments")
    .columns(["loan_id", "seq", "due", "principal_part", "interest_part", "paid", "pay_run_id"])
    .expression(selectDatedSchedule(trx, { loanId, startsAt: now }))
    .execute();

  return readLoan(trx, loanId);
};
