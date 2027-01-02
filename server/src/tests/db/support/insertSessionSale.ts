import { randomUUID } from "node:crypto";
import type { TPaymentType } from "@wrs/contract/sale";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TSaleLineRow = { productId: string; qty: number; unitPrice: number };

type TInsertSessionSaleOptions = {
  db: Kysely<TDatabase>;
  sessionId: string;
  amount: number;
  createdAt: string;
  paymentType?: TPaymentType;
  voidedAt?: string;
  lines?: readonly TSaleLineRow[];
};

export const insertSessionSale = async (options: TInsertSessionSaleOptions) => {
  const { db, sessionId, amount, createdAt, paymentType = "cash", voidedAt, lines = [] } = options;
  const id = randomUUID();

  await db
    .insertInto("walk_in_sales")
    .values({ id, drawer_session_id: sessionId, amount, payment_type: paymentType, created_at: createdAt, voided_at: voidedAt })
    .execute();

  if (lines.length > 0) {
    await db
      .insertInto("walk_in_sale_lines")
      .values(lines.map(({ productId, qty, unitPrice }) => ({ sale_id: id, product_id: productId, qty, unit_price: unitPrice })))
      .execute();
  }
};
