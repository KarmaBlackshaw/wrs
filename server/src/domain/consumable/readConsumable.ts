import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectConsumables } from "./selectConsumables.ts";
import { toConsumable } from "./toConsumable.ts";

export const readConsumable = async (trx: Transaction<TDatabase>, consumableId: string) => {
  const row = await selectConsumables(trx).where("c.id", "=", consumableId).executeTakeFirstOrThrow();

  return toConsumable(row);
};
