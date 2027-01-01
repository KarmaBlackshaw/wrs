import type { TWaterReadingListQuery } from "@wrs/contract/water";
import { expect, onTestFinished, test } from "vitest";
import { listWaterReadings } from "../../../../domain/waterReading/listWaterReadings.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const BEFORE_DAY = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000421";
const LOWER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000422";
const HIGHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000423";
const AFTER_DAY = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000424";

const READINGS = [
  { id: BEFORE_DAY, at: "2026-06-09T15:59:59.999Z", created_at: "2026-06-09T00:00:00Z" },
  { id: LOWER_ID, at: "2026-06-09T16:00:00.000Z", created_at: "2026-06-11T00:00:00Z" },
  { id: HIGHER_ID, at: "2026-06-09T16:00:00.000Z", created_at: "2026-06-10T00:00:00Z" },
  { id: AFTER_DAY, at: "2026-06-10T16:00:00.000Z", created_at: "2026-06-09T00:00:00Z" },
];

test("a day is a Manila day and readings of one instant come by id descending across pages", async () => {
  const { db } = await openSeededDb();
  onTestFinished(() => db.destroy());
  const ownerId = await readEmployeeId({ db, username: "owner" });
  await db.deleteFrom("water_readings").execute();

  await db
    .insertInto("water_readings")
    .values(READINGS.map((reading) => ({ ...reading, tds: 7, ph: null, logged_by: ownerId })))
    .execute();

  const list = (query: TWaterReadingListQuery) => runHandler({ db, actorId: ownerId, run: (ctx) => listWaterReadings(ctx, { query }) });

  const day = { from: "2026-06-10", to: "2026-06-10" };
  const both = await list(day);
  const first = await list({ ...day, page: 1, pageSize: 1 });
  const second = await list({ ...day, page: 2, pageSize: 1 });

  expect(both).toMatchObject({ total: 2, items: [{ id: HIGHER_ID }, { id: LOWER_ID }] });
  expect(first).toMatchObject({ total: 2, items: [{ id: HIGHER_ID }] });
  expect(second).toMatchObject({ total: 2, items: [{ id: LOWER_ID }] });
});
