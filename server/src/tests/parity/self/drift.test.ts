import { sql, type Kysely } from "kysely";
import { expect, inject, onTestFinished, test } from "vitest";
import type { TDatabase } from "../../../db/createDb.ts";
import { openDb } from "../../db/support/openDb.ts";
import { checkDrift } from "../oldSql/checkDrift.ts";
import { hashOldObjects } from "../oldSql/hashOldObjects.ts";
import { readOldObjects } from "../oldSql/readOldObjects.ts";
import { copyDatabase } from "../rig/copyDatabase.ts";

const HELPER = "app.page_bounds(jsonb)";
const OLD_LIMIT = "page_size_value <= 100 ";
const NEW_LIMIT = "page_size_value <= 200 ";

const openCopy = async () => {
  const { url, drop } = await copyDatabase({ serverUrl: inject("oracleUrl"), template: inject("parityTemplates").oracle });
  onTestFinished(drop);
  const db = openDb(url);
  onTestFinished(() => db.destroy());

  return db;
};

const readDefinition = async (db: Kysely<TDatabase>) => {
  const { definition } = await db.selectNoFrom(sql<string>`pg_get_functiondef(${HELPER}::regprocedure)`.as("definition")).executeTakeFirstOrThrow();

  return definition;
};

test("a changed helper is named, with the functions that use it", async () => {
  const db = await openCopy();
  const before = await readOldObjects(db);
  const hashes = hashOldObjects(before);
  const definition = await readDefinition(db);
  expect(definition).toContain(OLD_LIMIT);

  await sql.raw(definition.replace(OLD_LIMIT, NEW_LIMIT)).execute(db);
  const after = await readOldObjects(db);
  const drift = checkDrift({ objects: after, hashes });

  expect(checkDrift({ objects: before, hashes })).toEqual([]);

  expect(drift).toEqual([
    { object: "function app.page_bounds", change: "changed", functions: expect.arrayContaining(["list_customers", "list_expenses", "list_payments"]) },
  ]);

  expect(drift[0]?.functions).not.toContain("get_me");
});
