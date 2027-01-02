import { randomUUID } from "node:crypto";
import type { TPaymentMethod } from "@wrs/contract/payment";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

type TInsertVoidRefundOptions = {
  db: Kysely<TDatabase>;
  sessionId: string;
  createdBy: string;
  amount: number;
  createdAt: string;
  method?: TPaymentMethod;
};

export const insertVoidRefund = async ({ db, sessionId, createdBy, amount, createdAt, method = "cash" }: TInsertVoidRefundOptions) => {
  const voidId = randomUUID();

  await db
    .insertInto("voids")
    .values({
      id: voidId,
      ref_type: "walk_in_sale",
      ref_id: randomUUID(),
      reason: "Wrong item",
      requested_by: createdBy,
      status: "approved",
      amount,
      created_at: createdAt,
    })
    .execute();

  await db
    .insertInto("void_refunds")
    .values({ id: randomUUID(), void_id: voidId, amount, method, drawer_session_id: sessionId, created_by: createdBy, created_at: createdAt })
    .execute();
};
