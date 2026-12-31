import { createDb } from "../createDb.ts";
import { createPool } from "../createPool.ts";
import { migrateToLatest } from "../migrateToLatest.ts";
import { recreateDatabase } from "./recreateDatabase.ts";

export const buildDatabase = async (url: string) => {
  await recreateDatabase(url);
  const db = createDb(createPool(url));

  try {
    await migrateToLatest(db);
  } finally {
    await db.destroy();
  }
};
