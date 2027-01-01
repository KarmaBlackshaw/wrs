import { sql, type Transaction } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { TDatabase } from "../../db/createDb.ts";

export const readWalkInSale = async (trx: Transaction<TDatabase>, id: string) => {
  const { voidedAt, createdAt, updatedAt, ...sale } = await trx
    .selectFrom("walk_in_sales as w")
    .innerJoin("drawer_sessions as ds", "ds.id", "w.drawer_session_id")
    .innerJoin("employees as e", "e.id", "ds.cashier_id")
    .leftJoin("customers as c", "c.id", "w.customer_id")
    .select((eb) => [
      "w.id",
      "w.drawer_session_id as drawerSessionId",
      "w.customer_id as customerId",
      sql<string | null>`${eb.ref("c.first_name")} || ' ' || ${eb.ref("c.last_name")}`.as("customerName"),
      sql<string>`${eb.ref("e.first_name")} || ' ' || ${eb.ref("e.last_name")}`.as("byName"),
      jsonArrayFrom(
        eb
          .selectFrom("walk_in_sale_lines as l")
          .innerJoin("products as p", "p.id", "l.product_id")
          .select(["l.product_id as productId", "p.name as productName", "l.qty", "l.unit_price as unitPrice", "l.borrowed", "l.returned"])
          .whereRef("l.sale_id", "=", "w.id")
          .orderBy("p.name", (order) => order.collate("und-x-icu"))
          .orderBy("l.product_id")
      ).as("lines"),
      "w.amount",
      "w.payment_type as paymentType",
      "w.voided_at as voidedAt",
      "w.created_at as createdAt",
      "w.updated_at as updatedAt",
    ])
    .where("w.id", "=", id)
    .executeTakeFirstOrThrow();

  return { ...sale, voidedAt: voidedAt?.toISOString() ?? null, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
};
