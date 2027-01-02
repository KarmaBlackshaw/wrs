import type { TPayRun } from "@wrs/contract/payroll";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { payRunNotFound } from "../../lib/errors/payRunNotFound.ts";

export type TLockedPayRun = Pick<TPayRun, "id" | "frequency" | "periodStart" | "periodEnd">;

export const lockDraftPayRun = async (trx: Transaction<TDatabase>, id: string | null): Promise<TLockedPayRun> => {
  if (id == null) {
    throw invalidField("id");
  }

  const row = await trx
    .selectFrom("pay_runs")
    .select(["id", "frequency", "period_start as periodStart", "period_end as periodEnd", "status"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();

  if (!row) {
    throw payRunNotFound();
  }

  const { status, ...run } = row;

  if (status === "finalized") {
    throw new DomainError({ statusCode: 409, code: "payroll.finalized", message: "This pay run is finalized." });
  }

  return run;
};
