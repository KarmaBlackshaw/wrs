import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

type THoldEmployeeOptions = { db: Kysely<TDatabase>; id: string; mode?: "key share" | "update" };

export const holdEmployee = async ({ db, id, mode = "key share" }: THoldEmployeeOptions) => {
  const held = await holdTransaction(db);
  const row = held.selectFrom("employees").select("id").where("id", "=", id);
  await (mode === "update" ? row.forUpdate() : row.forKeyShare()).execute();

  return held;
};
