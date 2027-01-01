import { randomUUID } from "node:crypto";
import type { TPaymentType } from "@wrs/contract/sale";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertDeliveryOptions = {
  db: Kysely<TDatabase>;
  customerId: string;
  amount: number;
  createdAt: string;
  id?: string;
  paymentType?: TPaymentType;
  voidedAt?: string;
};

export const insertDelivery = async ({ db, customerId, amount, createdAt, id = randomUUID(), paymentType = "credit", voidedAt }: TInsertDeliveryOptions) => {
  const riderId = await readEmployeeId({ db, username: "rider1" });
  const tripId = randomUUID();

  await db.insertInto("trips").values({ id: tripId, rider_id: riderId, created_by: riderId, loaded_at: createdAt, created_at: createdAt }).execute();

  await db
    .insertInto("deliveries")
    .values({ id, trip_id: tripId, customer_id: customerId, amount, payment_type: paymentType, created_at: createdAt, voided_at: voidedAt })
    .execute();
};
