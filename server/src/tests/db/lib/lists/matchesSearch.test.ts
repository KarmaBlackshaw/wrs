import type { Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { matchesSearch } from "../../../../lib/lists/matchesSearch.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

const CREATED_AT = "2026-01-01T00:00:00Z";

const SUPPLIERS = [
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000021", name: "Niño Trading", contact_name: null },
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000022", name: "nino depot", contact_name: "Ana" },
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000023", name: "100% Water", contact_name: "Ben" },
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000024", name: "jug_supply", contact_name: "Cora" },
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000025", name: "north\\south", contact_name: "Dina" },
  { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000026", name: "Sixth Store", contact_name: "Reyes" },
];

const IDS = SUPPLIERS.map(({ id }) => id);

const EVERY_NAME = SUPPLIERS.map(({ name }) => name);

let db: Kysely<TDatabase>;

const searchNames = async (search: string | undefined) => {
  const rows = await db
    .selectFrom("suppliers")
    .select("name")
    .where("id", "in", IDS)
    .where((eb) => matchesSearch(search, [eb.ref("name"), eb.ref("contact_name")]))
    .orderBy("id")
    .execute();

  return rows.map(({ name }) => name);
};

beforeAll(async () => {
  const seeded = await openSeededDb();
  db = seeded.db;

  await db
    .insertInto("suppliers")
    .values(SUPPLIERS.map((supplier) => ({ ...supplier, created_at: CREATED_AT })))
    .execute();
});

afterAll(async () => {
  await db.destroy();
});

describe("matchesSearch", () => {
  test.each([
    { title: "ignores an accent in the column", search: "nino", names: ["Niño Trading", "nino depot"] },
    { title: "ignores an accent and the case of the search", search: "NIÑO", names: ["Niño Trading", "nino depot"] },
    { title: "reads % as text", search: "%", names: ["100% Water"] },
    { title: "reads _ as text", search: "_", names: ["jug_supply"] },
    { title: "reads a backslash as text", search: "\\", names: ["north\\south"] },
    { title: "matches by one column when another is null", search: "trading", names: ["Niño Trading"] },
    { title: "matches by the second column", search: "reyes", names: ["Sixth Store"] },
    { title: "finds nothing for text no column holds", search: "null", names: [] },
    { title: "keeps every row without a search", search: undefined, names: EVERY_NAME },
    { title: "keeps every row for an empty search", search: "", names: EVERY_NAME },
  ])("$title", async ({ search, names }) => {
    const found = await searchNames(search);

    expect(found).toEqual(names);
  });
});
