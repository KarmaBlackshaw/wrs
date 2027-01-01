import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createMeterReading } from "../../../../domain/meterReading/createMeterReading.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const NEWEST_AT = "2026-01-05T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cookies: Record<string, string>;
let newestId: string;

const log = (liters: number) => postRpc({ app: seeded.app, cookies, fn: "create_meter_reading", payload: { body: { liters } } });

const logInThePast = (liters: number) =>
  runHandler({
    db: seeded.db,
    actorId: ownerId,
    now: new Date("2025-12-01T00:00:00.000Z"),
    run: (ctx) => createMeterReading(ctx, { body: { liters } }),
  });

beforeAll(async () => {
  seeded = await openSeededApp();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cookies = await logInCookies({ app: seeded.app, username: "owner" });
});

beforeEach(async () => {
  newestId = randomUUID();
  await seeded.db.deleteFrom("meter_readings").execute();
  await seeded.db.insertInto("meter_readings").values({ id: newestId, liters: 100, at: NEWEST_AT, logged_by: ownerId, created_at: NEWEST_AT }).execute();
});

afterAll(async () => {
  await seeded.close();
});

test("a lower reading sent at the same moment waits and is refused with the new last", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("meter_readings").select("id").where("id", "=", newestId).forKeyShare().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => log(500), second: () => log(400) });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);

  expect(responses[1]?.json()).toEqual({
    code: "meter.below_last",
    message: "Meter reading can't be lower than the last one.",
    details: { liters: 400, last: 500 },
  });
});

test("a reading equal to the last is accepted", async () => {
  const response = await log(100);

  expect(response.json()).toMatchObject({ liters: 100 });
});

test("the newest reading is the latest by time, not the one created last", async () => {
  await seeded.db
    .insertInto("meter_readings")
    .values({ id: randomUUID(), liters: 50, at: "2026-01-04T00:00:00.000Z", logged_by: ownerId, created_at: "2026-01-06T00:00:00.000Z" })
    .execute();

  const response = await log(99);

  expect(response.json()).toMatchObject({ code: "meter.below_last", details: { liters: 99, last: 100 } });
});

test("a reading logged in the past is compared with the newest one", async () => {
  await expect(logInThePast(99)).rejects.toMatchObject({ body: { code: "meter.below_last", details: { liters: 99, last: 100 } } });
  await expect(logInThePast(100)).resolves.toMatchObject({ liters: 100, at: "2025-12-01T00:00:00.000Z" });
});
