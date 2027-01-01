import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertPaymentOptions = { db: Kysely<TDatabase>; customerId: string; amount: number; createdAt: string; voidedAt?: string };

export const insertPayment = async ({ db, customerId, amount, createdAt, voidedAt }: TInsertPaymentOptions) => {
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await db
    .insertInto("payments")
    .values({ id: randomUUID(), customer_id: customerId, amount, collected_by: ownerId, source: "owner", created_at: createdAt, voided_at: voidedAt })
    .execute();
};
