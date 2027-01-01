import { randomUUID } from "node:crypto";
import type { TPaymentType } from "@wrs/contract/sale";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { readEmployeeId } from "./readEmployeeId.ts";

type TInsertWalkInSaleOptions = {
  db: Kysely<TDatabase>;
  customerId?: string;
  amount: number;
  createdAt: string;
  id?: string;
  paymentType?: TPaymentType;
  voidedAt?: string;
};

export const insertWalkInSale = async ({
  db,
  customerId,
  amount,
  createdAt,
  id = randomUUID(),
  paymentType = "credit",
  voidedAt,
}: TInsertWalkInSaleOptions) => {
  const cashierId = await readEmployeeId({ db, username: "cashier" });
  const sessionId = randomUUID();

  await db
    .insertInto("drawer_sessions")
    .values({ id: sessionId, cashier_id: cashierId, opened_at: createdAt, opening_cash: 0, closed_at: createdAt, created_at: createdAt })
    .execute();

  await db
    .insertInto("walk_in_sales")
    .values({
      id,
      drawer_session_id: sessionId,
      customer_id: customerId,
      amount,
      payment_type: paymentType,
      created_at: createdAt,
      voided_at: voidedAt,
    })
    .execute();
};
