import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { holdTransaction } from "./holdTransaction.ts";

type THoldContainerTypeOptions = { db: Kysely<TDatabase>; code: string; mode: "key share" | "update" };

export const holdContainerType = async ({ db, code, mode }: THoldContainerTypeOptions) => {
  const held = await holdTransaction(db);
  const row = held.selectFrom("container_types").select("code").where("code", "=", code);
  await (mode === "update" ? row.forUpdate() : row.forKeyShare()).execute();

  return held;
};
