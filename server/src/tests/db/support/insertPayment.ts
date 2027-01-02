import { randomUUID } from "node:crypto";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertPaymentOptions = {
  db: Kysely<TDatabase>;
  customerId: string;
  amount: number;
  createdAt: string;
  voidedAt?: string;
  tripId?: string;
  method?: TPaymentMethod;
  drawerSessionId?: string;
};

export const insertPayment = async ({ db, customerId, amount, createdAt, voidedAt, tripId, method, drawerSessionId }: TInsertPaymentOptions) => {
  const ownerId = await readEmployeeId({ db, username: "owner" });

  await db
    .insertInto("payments")
    .values({
      id: randomUUID(),
      customer_id: customerId,
      amount,
      collected_by: ownerId,
      source: "owner",
      created_at: createdAt,
      voided_at: voidedAt,
      trip_id: tripId,
      method,
      drawer_session_id: drawerSessionId,
    })
    .execute();
};
