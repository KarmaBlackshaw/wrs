import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

export const holdConsumable = async ({ db, id }: { db: Kysely<TDatabase>; id: string }) => {
  const held = await holdTransaction(db);
  await held.selectFrom("consumables").select("id").where("id", "=", id).forKeyShare().execute();

  return held;
};
