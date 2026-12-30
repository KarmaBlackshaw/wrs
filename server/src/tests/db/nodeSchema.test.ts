import { afterAll, beforeAll, describe, expect, inject, test } from "vitest";
import { buildDatabase } from "../../db/local/buildDatabase.ts";
import { openDb } from "./support/openDb.ts";
import { readAfterPlanting } from "./support/readAfterPlanting.ts";
import { readNodeObjects } from "./support/readNodeObjects.ts";
import { toOwnDatabaseUrl } from "./support/toOwnDatabaseUrl.ts";

const NODE_OBJECTS = ["extension plpgsql", "extension unaccent", "function app.touch_updated_at()", "schema app", "schema public"];

const PLANTED_OBJECTS = [
  { statement: "create function public.planted() returns int language sql as 'select 1'", object: "function public.planted()" },
  { statement: "create view public.planted as select 1 as one", object: "view public.planted" },
  { statement: "create materialized view public.planted as select 1 as one", object: "materialized view public.planted" },
  { statement: "create policy planted on public.roles using (true)", object: "policy public.roles.planted" },
  { statement: "alter table public.roles enable row level security", object: "row level security public.roles" },
  { statement: "create schema planted", object: "schema planted" },
  { statement: "create extension pgcrypto", object: "extension pgcrypto" },
  { statement: "drop trigger touch_updated_at on public.roles", object: "updated_at without trigger public.roles" },
];

const node = openDb(inject("nodeUrl"));
const ownUrl = toOwnDatabaseUrl(inject("nodeUrl"));
const own = openDb(ownUrl);

beforeAll(() => buildDatabase(ownUrl));

afterAll(async () => {
  await node.destroy();
  await own.destroy();
});

describe("migrated schema", () => {
  test("keeps only the timestamp function, no view, no policy and no row level security", async () => {
    const objects = await readNodeObjects(node);

    expect(objects).toEqual(NODE_OBJECTS);
  });

  test.for(PLANTED_OBJECTS)("reports a planted $object", async ({ statement, object }, { expect }) => {
    const objects = await readAfterPlanting({ db: own, statement, read: readNodeObjects });

    expect(objects).toEqual([...NODE_OBJECTS, object].sort());
  });
});
