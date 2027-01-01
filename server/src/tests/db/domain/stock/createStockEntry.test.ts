import { randomUUID } from "node:crypto";
import type { TStockEntryBody } from "@wrs/contract/consumable";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdConsumable } from "../../support/holdConsumable.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cashierId: string;
let ownerCookies: Record<string, string>;
let cashierCookies: Record<string, string>;
let consumableId: string;

const toRestock = (qty: number): TStockEntryBody => ({ kind: "restock", consumableId, qty });

const toStockTake = (counted: number): TStockEntryBody => ({ kind: "stock_take", consumableId, counted, reason: "Count" });

const countAsOwner = (counted: number) =>
  postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_stock_entry", payload: { body: toStockTake(counted) } });

const restockAsCashier = (qty: number) =>
  seeded.app.inject({
    method: "POST",
    url: "/api/rpc/create_stock_entry",
    payload: { body: toRestock(qty) },
    cookies: cashierCookies,
    headers: { "x-workspace": "cashier" },
  });

const addStock = async (qty: number) => {
  await seeded.db
    .insertInto("stock_entries")
    .values({ id: randomUUID(), consumable_id: consumableId, kind: "restock", qty, created_by: ownerId, created_at: "2026-01-01T00:00:00Z" })
    .execute();
};

const readOnHand = async () => {
  const { onHand } = await seeded.db
    .selectFrom("stock_entries")
    .select((eb) => eb.fn.sum<number>("qty").as("onHand"))
    .where("consumable_id", "=", consumableId)
    .executeTakeFirstOrThrow();

  return onHand;
};

const holdEmployee = async (id: string) => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("employees").select("id").where("id", "=", id).forUpdate().execute();

  return held;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  ownerCookies = await logInCookies({ app, username: "owner" });
  cashierCookies = await logInCookies({ app, username: "cashier" });
});

beforeEach(async () => {
  consumableId = randomUUID();
  await insertConsumable({ db: seeded.db, id: consumableId, name: "Cap" });
  await addStock(10);
});

afterAll(async () => {
  await seeded.close();
});

describe("stock entries sent at the same moment", () => {
  test("two stock takes leave on hand equal to the second count", async () => {
    const held = await holdConsumable({ db: seeded.db, id: consumableId });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => countAsOwner(4), second: () => countAsOwner(7) });

    const onHand = await readOnHand();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(onHand).toBe(7);
  });

  test("a restock behind a stock take is added on top of the count", async () => {
    const held = await holdEmployee(ownerId);

    const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => countAsOwner(4), second: () => restockAsCashier(3) });

    const onHand = await readOnHand();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(onHand).toBe(7);
  });

  test("a stock take behind a restock counts the restocked goods", async () => {
    const held = await holdEmployee(cashierId);

    const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => restockAsCashier(3), second: () => countAsOwner(4) });

    const onHand = await readOnHand();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(onHand).toBe(4);
  });
});

test("a restock that waits for a rename answers the new name", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("consumables").select("id").where("id", "=", consumableId).forUpdate().execute();
  await held.updateTable("consumables").set({ name: "Lid" }).where("id", "=", consumableId).execute();

  const call = startTracked(() => restockAsCashier(3));
  const isWaiting = await waitForLockWait({ db: seeded.db, isSettled: call.isSettled });
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(response.json()).toMatchObject({ consumableName: "Lid", qty: 3 });
});

test.each([
  { counted: 10.0005, qty: 0.001 },
  { counted: 9.9995, qty: 0 },
  { counted: 9.9985, qty: -0.001 },
])("a count of $counted against 10 on hand stores $qty", async ({ counted, qty }) => {
  const response = await countAsOwner(counted);

  expect(response.json()).toMatchObject({ qty });
});
