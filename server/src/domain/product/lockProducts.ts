import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const lockProducts = async (trx: Transaction<TDatabase>, productIds: readonly string[]) => {
  await trx.selectFrom("products").select("id").where("id", "in", productIds).orderBy("id").forKeyShare().execute();
};
