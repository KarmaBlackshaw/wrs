import { randomUUID } from "node:crypto";
import type { TPaymentType } from "@wrs/contract/sale";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TDeliveryLineRow = { productId: string; qty: number; unitPrice: number; emptiesCollected?: number };

type TInsertTripDeliveryOptions = {
  db: Kysely<TDatabase>;
  tripId: string;
  customerId: string;
  amount: number;
  id?: string;
  paymentType?: TPaymentType;
  createdAt?: string;
  updatedAt?: string;
  voidedAt?: string;
  lines?: readonly TDeliveryLineRow[];
};

export const insertTripDelivery = async (options: TInsertTripDeliveryOptions) => {
  const { db, tripId, customerId, amount, id = randomUUID(), paymentType = "credit", voidedAt, lines = [] } = options;
  const { createdAt = "2026-03-10T02:00:00.000Z", updatedAt = createdAt } = options;

  await db
    .insertInto("deliveries")
    .values({
      id,
      trip_id: tripId,
      customer_id: customerId,
      amount,
      payment_type: paymentType,
      created_at: createdAt,
      updated_at: updatedAt,
      voided_at: voidedAt,
    })
    .execute();

  if (lines.length > 0) {
    await db
      .insertInto("delivery_lines")
      .values(
        lines.map(({ productId, qty, unitPrice, emptiesCollected = 0 }) => ({
          delivery_id: id,
          product_id: productId,
          qty,
          unit_price: unitPrice,
          empties_collected: emptiesCollected,
        }))
      )
      .execute();
  }

  return id;
};
