import type { TVoidRefType } from "@wrs/contract/void";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export type TVoidRef = { refType: TVoidRefType; refId: string };

export const lockVoidRecord = async (trx: Transaction<TDatabase>, { refType, refId }: TVoidRef) => {
  if (refType === "delivery") {
    const delivery = await trx
      .selectFrom("deliveries")
      .select(["amount", "payment_type as paymentType", "trip_id as tripId", "voided_at as voidedAt"])
      .where("id", "=", refId)
      .forUpdate()
      .executeTakeFirst();

    return delivery && { ...delivery, drawerSessionId: null };
  }

  if (refType === "walk_in_sale") {
    const sale = await trx
      .selectFrom("walk_in_sales")
      .select(["amount", "payment_type as paymentType", "drawer_session_id as drawerSessionId", "voided_at as voidedAt"])
      .where("id", "=", refId)
      .forUpdate()
      .executeTakeFirst();

    return sale && { ...sale, tripId: null };
  }

  const payment = await trx
    .selectFrom("payments")
    .select(["amount", "method as paymentType", "drawer_session_id as drawerSessionId", "trip_id as tripId", "voided_at as voidedAt"])
    .where("id", "=", refId)
    .forUpdate()
    .executeTakeFirst();

  return payment;
};
