import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertPayAdjustmentOptions = {
  db: Kysely<TDatabase>;
  id?: string;
  runId: string;
  employeeId: string;
  amount: number;
  reason?: string;
  createdAt?: string;
};

export const insertPayAdjustment = async ({
  db,
  id = randomUUID(),
  runId,
  employeeId,
  amount,
  reason = "Bonus",
  createdAt = "2026-06-10T00:00:00Z",
}: TInsertPayAdjustmentOptions) => {
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await db
    .insertInto("pay_line_adjustments")
    .values({ id, run_id: runId, employee_id: employeeId, amount, reason, created_by: ownerId, created_at: createdAt })
    .execute();

  return id;
};
