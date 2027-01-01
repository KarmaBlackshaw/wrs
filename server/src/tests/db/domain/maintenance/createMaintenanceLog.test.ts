import { randomUUID } from "node:crypto";
import type { TMaintenanceLogBody } from "@wrs/contract/maintenance";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addStockInsertFailure } from "../../support/addStockInsertFailure.ts";
import { holdConsumable } from "../../support/holdConsumable.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;
let consumableId: string;

const replace = (changes: Partial<TMaintenanceLogBody> = {}) => {
  const body: TMaintenanceLogBody = { consumableId, at: "2026-01-05T00:00:00.000Z", meterLiters: 100, ...changes };

  return postRpc({ app: seeded.app, cookies, fn: "create_maintenance_log", payload: { body } });
};

const readLogs = async () => {
  const logs = await seeded.db.selectFrom("maintenance_logs").select("id").where("consumable_id", "=", consumableId).execute();

  return logs;
};

const readEntries = async () => {
  const entries = await seeded.db
    .selectFrom("stock_entries")
    .select(["qty", "kind", "ref_type as refType", "ref_id as refId"])
    .where("consumable_id", "=", consumableId)
    .execute();

  return entries;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  cookies = await logInCookies({ app: seeded.app, username: "owner" });
});

beforeEach(async () => {
  consumableId = randomUUID();
  await insertConsumable({ db: seeded.db, id: consumableId, name: "Filter", kind: "maintenance" });
});

afterAll(async () => {
  await seeded.close();
});

test("a replacement with nothing on hand saves the log and leaves minus one", async () => {
  const response = await replace();

  const [log] = await readLogs();
  const entries = await readEntries();
  expect(response.statusCode).toBe(200);
  expect(entries).toEqual([{ qty: -1, kind: "maintenance", refType: "maintenance_log", refId: log?.id }]);
});

test("a failing stock entry leaves no log", async () => {
  await addStockInsertFailure(seeded.db);

  const response = await replace();

  const logs = await readLogs();
  const entries = await readEntries();
  expect(response.statusCode).toBe(500);
  expect(logs).toEqual([]);
  expect(entries).toEqual([]);
});

test("the same replacement sent twice at one moment waits and is saved twice", async () => {
  const held = await holdConsumable({ db: seeded.db, id: consumableId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => replace(), second: () => replace() });

  const logs = await readLogs();
  const entries = await readEntries();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(logs).toHaveLength(2);
  expect(entries.map(({ qty }) => qty)).toEqual([-1, -1]);
});

test("a kind changed while the replacement waits is refused", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("consumables").select("id").where("id", "=", consumableId).forUpdate().execute();
  await held.updateTable("consumables").set({ kind: "general" }).where("id", "=", consumableId).execute();

  const call = startTracked(() => replace());
  const isWaiting = await waitForLockWait({ db: seeded.db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  const logs = await readLogs();
  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "validation", message: "Consumable is not a maintenance item.", details: { field: "consumableId" } });
  expect(logs).toEqual([]);
});

test("the time of a replacement is cut to the millisecond, not rounded", async () => {
  const response = await replace({ at: "2026-01-05T00:00:00.1239Z" });

  expect(response.json()).toMatchObject({ lastReplacedAt: "2026-01-05T00:00:00.123Z" });
});
