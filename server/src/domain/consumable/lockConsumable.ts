import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const lockConsumable = async (trx: Transaction<TDatabase>, consumableId: string | null) => {
  const consumable = await trx.selectFrom("consumables").select(["id", "kind"]).where("id", "=", consumableId).forUpdate().executeTakeFirst();

  return consumable;
};
