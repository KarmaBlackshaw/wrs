import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertCreditAdjustmentOptions = { db: Kysely<TDatabase>; customerId: string; amount: number; createdAt: string; id?: string; reason?: string };

export const insertCreditAdjustment = async (options: TInsertCreditAdjustmentOptions) => {
  const { db, customerId, amount, createdAt, id = randomUUID(), reason = "Correction" } = options;
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await db.insertInto("credit_adjustments").values({ id, customer_id: customerId, amount, reason, created_by: ownerId, created_at: createdAt }).execute();
};
