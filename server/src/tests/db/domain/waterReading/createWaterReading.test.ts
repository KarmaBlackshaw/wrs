import type { TWaterReadingBody } from "@wrs/contract/water";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createWaterReading } from "../../../../domain/waterReading/createWaterReading.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const RANGE_START = "2026-06-10T00:00:00.000Z";

let db: Awaited<ReturnType<typeof openSeededDb>>["db"];
let ownerId: string;

const addRange = async (value: { min: number; max: number }, effectiveFrom: string) => {
  await db
    .insertInto("settings")
    .values({ key: "water.tdsRangePpm", value: JSON.stringify(value), effective_from: effectiveFrom })
    .execute();
};

const log = (body: TWaterReadingBody, now = "2026-06-15T04:00:00.000Z") =>
  runHandler({ db, actorId: ownerId, now: new Date(now), run: (ctx) => createWaterReading(ctx, { body }) });

beforeAll(async () => {
  ({ db } = await openSeededDb());
  ownerId = await readEmployeeId({ db, username: "owner" });
});

beforeEach(async () => {
  await db.deleteFrom("settings").where("key", "=", "water.tdsRangePpm").execute();
});

afterAll(async () => {
  await db.destroy();
});

test.each([
  { tds: 4.99, isOutOfRange: true },
  { tds: 5, isOutOfRange: false },
  { tds: 10, isOutOfRange: false },
  { tds: 10.01, isOutOfRange: true },
  { tds: 10.004, isOutOfRange: false },
])("$tds against a range of 5 to 10", async ({ tds, isOutOfRange }) => {
  await addRange({ min: 5, max: 10 }, RANGE_START);

  const reading = await log({ tds });

  expect(reading.isOutOfRange).toBe(isOutOfRange);
});

test("a reading without a range is not out of range", async () => {
  const reading = await log({ tds: 9999 });

  expect(reading.isOutOfRange).toBe(false);
});

test("the ph is saved and returned", async () => {
  const reading = await log({ tds: 7, ph: 6.5 });

  expect(reading.ph).toBe(6.5);
});

test("a reading takes the range in force at its own time", async () => {
  await addRange({ min: 0, max: 20 }, "2026-01-01T00:00:00.000Z");
  await addRange({ min: 0, max: 10 }, RANGE_START);

  const before = await log({ tds: 12 }, "2026-06-09T23:59:59.999Z");
  const atStart = await log({ tds: 12 }, RANGE_START);

  expect(before.isOutOfRange).toBe(false);
  expect(atStart.isOutOfRange).toBe(true);
});
