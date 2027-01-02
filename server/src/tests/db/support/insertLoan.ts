import type { TLoanMethod, TLoanStatus, TLoanType } from "@wrs/contract/loan";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertLoanOptions = {
  db: Kysely<TDatabase>;
  id: string;
  employeeId: string;
  type?: TLoanType;
  principal?: number;
  ratePct?: number;
  method?: TLoanMethod | null;
  termMonths?: number | null;
  status?: TLoanStatus;
  createdAt?: string;
  releasedAt?: string;
};

export const insertLoan = async ({
  db,
  id,
  employeeId,
  type = "loan",
  principal = 900,
  ratePct = 2,
  method = "flat",
  termMonths = 3,
  status = "requested",
  createdAt = "2026-06-01T00:00:00Z",
  releasedAt,
}: TInsertLoanOptions) => {
  await db
    .insertInto("loans")
    .values({
      id,
      employee_id: employeeId,
      type,
      principal,
      rate_pct: ratePct,
      method,
      term_months: termMonths,
      status,
      created_at: createdAt,
      released_at: releasedAt,
    })
    .execute();
};
