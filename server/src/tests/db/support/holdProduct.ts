import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

type THoldProductOptions = { db: Kysely<TDatabase>; id: string; mode?: "key share" | "update" };

export const holdProduct = async ({ db, id, mode = "key share" }: THoldProductOptions) => {
  const held = await holdTransaction(db);
  const row = held.selectFrom("products").select("id").where("id", "=", id);
  await (mode === "update" ? row.forUpdate() : row.forKeyShare()).execute();

  return held;
};
