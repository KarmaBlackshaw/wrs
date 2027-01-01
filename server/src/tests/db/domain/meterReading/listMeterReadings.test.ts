import type { TMeterReadingListQuery } from "@wrs/contract/maintenance";
import { afterAll, beforeAll, expect, test } from "vitest";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const LOWER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000421";
const HIGHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000422";
const BEFORE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000423";
const START_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000424";
const NEXT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000425";

const ROWS = [
  { id: BEFORE_ID, at: "2026-06-14T15:59:59.999Z" },
  { id: START_ID, at: "2026-06-14T16:00:00.000Z" },
  { id: LOWER_ID, at: "2026-06-15T15:59:59.999Z" },
  { id: HIGHER_ID, at: "2026-06-15T15:59:59.999Z" },
  { id: NEXT_ID, at: "2026-06-15T16:00:00.000Z" },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const list = (query: TMeterReadingListQuery) => postRpc({ app: seeded.app, cookies, fn: "list_meter_readings", payload: { query } });

beforeAll(async () => {
  seeded = await openSeededApp();
  const ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cookies = await logInCookies({ app: seeded.app, username: "owner" });
  await seeded.db.deleteFrom("meter_readings").execute();

  await seeded.db
    .insertInto("meter_readings")
    .values(ROWS.map(({ id, at }) => ({ id, at, liters: 1, logged_by: ownerId, created_at: at })))
    .execute();
});

afterAll(async () => {
  await seeded.close();
});

test("one Manila day holds the readings from its start up to the next day", async () => {
  const response = await list({ date: "2026-06-15" });

  expect(response.json()).toMatchObject({ total: 3, items: [{ id: HIGHER_ID }, { id: LOWER_ID }, { id: START_ID }] });
});

test("readings at one instant come back by id descending, also across pages", async () => {
  const first = await list({ date: "2026-06-15", page: 1, pageSize: 1 });
  const second = await list({ date: "2026-06-15", page: 2, pageSize: 1 });

  expect(first.json()).toMatchObject({ total: 3, items: [{ id: HIGHER_ID }] });
  expect(second.json()).toMatchObject({ total: 3, items: [{ id: LOWER_ID }] });
});
