import { Kysely, PostgresDialect } from "kysely";
import type { Pool } from "pg";
import type { DB } from "./types.gen.ts";

export type TDatabase = DB;

export const createDb = (pool: Pool) => new Kysely<TDatabase>({ dialect: new PostgresDialect({ pool }) });
