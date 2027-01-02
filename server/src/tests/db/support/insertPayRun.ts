import { randomUUID } from "node:crypto";
import type { TPayFrequency } from "@wrs/contract/employee";
import type { TPayRunStatus } from "@wrs/contract/payroll";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertPayRunOptions = {
  db: Kysely<TDatabase>;
  id?: string;
  frequency?: TPayFrequency;
  periodStart: string;
  periodEnd: string;
  status?: TPayRunStatus;
  finalizedBy?: string;
  finalizedAt?: string;
};

export const insertPayRun = async ({
  db,
  id = randomUUID(),
  frequency = "weekly",
  periodStart,
  periodEnd,
  status = "draft",
  finalizedBy,
  finalizedAt,
}: TInsertPayRunOptions) => {
  await db
    .insertInto("pay_runs")
    .values({
      id,
      frequency,
      period_start: periodStart,
      period_end: periodEnd,
      status,
      finalized_by: finalizedBy,
      finalized_at: finalizedAt,
      created_at: "2026-01-01T00:00:00Z",
    })
    .execute();

  return id;
};
