import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertInstallmentOptions = {
  db: Kysely<TDatabase>;
  loanId: string;
  seq: number;
  principalPart: number;
  interestPart?: number;
  due?: string;
  paid?: boolean;
  payRunId?: string;
};

export const insertInstallment = async (options: TInsertInstallmentOptions) => {
  const { db, loanId, seq, principalPart, interestPart = 0, due = "2026-07-01", paid = false, payRunId } = options;

  await db
    .insertInto("installments")
    .values({ loan_id: loanId, seq, due, principal_part: principalPart, interest_part: interestPart, paid, pay_run_id: payRunId })
    .execute();
};
