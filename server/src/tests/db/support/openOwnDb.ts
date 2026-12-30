import { onTestFinished } from "vitest";
import { openDb } from "./openDb.ts";

export const openOwnDb = (url: string) => {
  const db = openDb(url);
  onTestFinished(() => db.destroy());

  return db;
};
