import { randomUUID } from "node:crypto";
import { toDatabaseUrl } from "../../../db/local/toDatabaseUrl.ts";

export const toOwnDatabaseUrl = (url: string) => toDatabaseUrl({ url, database: `test_${randomUUID().replaceAll("-", "")}` });
