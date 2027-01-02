import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const lockRefundDrawer = async (trx: Transaction<TDatabase>, requestedBy: string) => {
  const session = await trx
    .selectFrom("drawer_sessions")
    .select("id")
    .where("closed_at", "is", null)
    .orderBy(
      (eb) => eb("cashier_id", "=", requestedBy),
      (order) => order.desc()
    )
    .orderBy("opened_at", (order) => order.desc())
    .orderBy("id")
    .limit(1)
    .forUpdate()
    .executeTakeFirst();

  return session?.id ?? null;
};
