import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

export const insertContainerType = async ({ db, code }: { db: Kysely<TDatabase>; code: string }) => {
  await db.insertInto("container_types").values({ code, deliverable: true, deposit_amount: 0 }).execute();
};
