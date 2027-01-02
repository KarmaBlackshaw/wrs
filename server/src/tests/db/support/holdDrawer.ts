import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

export const holdDrawer = async ({ db, id }: { db: Kysely<TDatabase>; id: string }) => {
  const held = await holdTransaction(db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", id).forUpdate().execute();

  return held;
};
