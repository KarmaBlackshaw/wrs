import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

export const insertRole = async ({ db, id, name }: { db: Kysely<TDatabase>; id: string; name: string }) => {
  await db.insertInto("roles").values({ id, name, created_at: CREATED_AT, updated_at: CREATED_AT }).execute();
};
