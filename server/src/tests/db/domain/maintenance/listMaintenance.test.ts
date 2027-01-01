import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { listMaintenance } from "../../../../domain/maintenance/listMaintenance.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-15T16:00:00.000Z");
const CREATED_AT = "2026-01-01T00:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const addItem = async ({ id = randomUUID(), ...item }: { id?: string; intervalLiters?: number; intervalDays?: number }) => {
  await insertConsumable({ db: seeded.db, id, name: "Filter", kind: "maintenance", ...item });

  return id;
};

type TLog = { consumableId: string; id?: string; at?: string; createdAt?: string; meterLiters?: number };

const addLog = async ({ consumableId, id = randomUUID(), at = CREATED_AT, createdAt = CREATED_AT, meterLiters = 0 }: TLog) => {
  await seeded.db
    .insertInto("maintenance_logs")
    .values({ id, consumable_id: consumableId, at, meter_liters: meterLiters, logged_by: ownerId, created_at: createdAt })
    .execute();
};

const addReading = async (liters: number) => {
  await seeded.db.insertInto("meter_readings").values({ id: randomUUID(), liters, at: CREATED_AT, logged_by: ownerId, created_at: CREATED_AT }).execute();
};

const list = () => runHandler({ db: seeded.db, actorId: ownerId, now: NOW, run: listMaintenance });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("maintenance_logs").execute();
  await seeded.db.deleteFrom("meter_readings").execute();
  await seeded.db.updateTable("consumables").set({ kind: "general" }).execute();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each([
  { litersSince: 799, status: "ok" },
  { litersSince: 800, status: "due" },
  { litersSince: 999, status: "due" },
  { litersSince: 1000, status: "overdue" },
])("$litersSince of 1000 litres is $status", async ({ litersSince, status }) => {
  await addReading(2000);
  const consumableId = await addItem({ intervalLiters: 1000 });
  await addLog({ consumableId, meterLiters: 2000 - litersSince });

  const items = await list();

  expect(items).toMatchObject([{ litersSince, status }]);
});

test.each([
  { at: "2026-06-09T15:59:59.999Z", daysSince: 7, status: "ok" },
  { at: "2026-06-08T15:59:59.999Z", daysSince: 8, status: "due" },
  { at: "2026-06-07T15:59:59.999Z", daysSince: 9, status: "due" },
  { at: "2026-06-06T15:59:59.999Z", daysSince: 10, status: "overdue" },
])("a replacement at $at is $daysSince of 10 Manila days old and $status", async ({ at, daysSince, status }) => {
  const consumableId = await addItem({ intervalDays: 10 });
  await addLog({ consumableId, at });

  const items = await list();

  expect(items).toMatchObject([{ daysSince, status }]);
});

test("an item that was never replaced is overdue", async () => {
  await addItem({ intervalLiters: 1000, intervalDays: 10 });

  const items = await list();

  expect(items).toMatchObject([{ lastReplacedAt: null, litersSince: null, daysSince: null, status: "overdue" }]);
});

test("a replacement dated after now is not counted yet", async () => {
  const consumableId = await addItem({});
  await addLog({ consumableId, at: "2026-06-01T00:00:00.000Z" });
  await addLog({ consumableId, at: "2026-06-15T16:00:00.001Z" });

  const items = await list();

  expect(items).toMatchObject([{ lastReplacedAt: "2026-06-01T00:00:00.000Z" }]);
});

test("of two replacements at one time the later created one counts", async () => {
  await addReading(2000);
  const consumableId = await addItem({});
  await addLog({ consumableId, id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000413", createdAt: "2026-01-03T00:00:00Z", meterLiters: 1900 });
  await addLog({ consumableId, id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000414", createdAt: "2026-01-02T00:00:00Z", meterLiters: 100 });

  const items = await list();

  expect(items).toMatchObject([{ litersSince: 100 }]);
});

test("a meter below the replacement counts zero litres, not a negative number", async () => {
  await addReading(100);
  const consumableId = await addItem({ intervalLiters: 1000 });
  await addLog({ consumableId, meterLiters: 500 });

  const items = await list();

  expect(items).toMatchObject([{ litersSince: 0 }]);
});

test("a replacement with no meter reading at all counts zero litres", async () => {
  const consumableId = await addItem({ intervalLiters: 1000 });
  await addLog({ consumableId });

  const items = await list();

  expect(items).toMatchObject([{ litersSince: 0, status: "ok" }]);
});

test("items created at one instant come back by id", async () => {
  const lowerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000411";
  const higherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000412";
  await addItem({ id: higherId });
  await addItem({ id: lowerId });

  const items = await list();

  expect(items.map(({ consumableId }) => consumableId)).toEqual([lowerId, higherId]);
});
