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
};

export const insertInstallment = async ({ db, loanId, seq, principalPart, interestPart = 0, due = "2026-07-01", paid = false }: TInsertInstallmentOptions) => {
  await db.insertInto("installments").values({ loan_id: loanId, seq, due, principal_part: principalPart, interest_part: interestPart, paid }).execute();
};
