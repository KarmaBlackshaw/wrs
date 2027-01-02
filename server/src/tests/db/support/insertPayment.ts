import { randomUUID } from "node:crypto";
import type { TPaymentMethod, TPaymentSource } from "@wrs/contract/payment";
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
  id?: string;
  source?: TPaymentSource;
  collectedBy?: string;
};

export const insertPayment = async (options: TInsertPaymentOptions) => {
  const { db, customerId, amount, createdAt, voidedAt, tripId, method, drawerSessionId, id = randomUUID(), source = "owner" } = options;
  const collectedBy = options.collectedBy ?? (await readEmployeeId({ db, username: "owner" }));

  await db
    .insertInto("payments")
    .values({
      id,
      customer_id: customerId,
      amount,
      collected_by: collectedBy,
      source,
      created_at: createdAt,
      voided_at: voidedAt,
      trip_id: tripId,
      method,
      drawer_session_id: drawerSessionId,
    })
    .execute();
};
