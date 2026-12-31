import { inject } from "vitest";
import { buildDatabase } from "../../../db/local/buildDatabase.ts";
import { copyRows } from "../../../db/local/copyRows.ts";
import { openDb } from "./openDb.ts";
import { toOwnDatabaseUrl } from "./toOwnDatabaseUrl.ts";

export const openSeededDb = async () => {
  const url = toOwnDatabaseUrl(inject("nodeUrl"));
  await buildDatabase(url);
  const db = openDb(url);
  const source = openDb(inject("oracleUrl"));

  try {
    await copyRows({ from: source, to: db });
  } finally {
    await source.destroy();
  }

  return { url, db };
};
