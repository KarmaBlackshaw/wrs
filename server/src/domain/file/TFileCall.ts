import type { Kysely } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export type TFileCall = { db: Kysely<TDatabase>; filesDir: string; employeeId: string; id: string };
