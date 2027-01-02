import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertShortageOptions = {
  db: Kysely<TDatabase>;
  id?: string;
  refId?: string;
  employeeId: string;
  cash?: number;
  containers?: number;
  source?: "trip" | "drawer";
  createdAt?: string;
  excludedRunId?: string;
  deductedRunId?: string;
  dismissedAt?: string;
};

export const insertShortage = async ({
  db,
  id = randomUUID(),
  refId = randomUUID(),
  employeeId,
  cash = 1,
  containers = 0,
  source = "trip",
  createdAt = "2026-06-02T04:00:00Z",
  excludedRunId,
  deductedRunId,
  dismissedAt,
}: TInsertShortageOptions) => {
  await db
    .insertInto("shortages")
    .values({
      id,
      employee_id: employeeId,
      source,
      ref_id: refId,
      cash,
      containers,
      excluded_run_id: excludedRunId,
      deducted_run_id: deductedRunId,
      dismissed_at: dismissedAt,
      created_at: createdAt,
    })
    .execute();

  return id;
};
