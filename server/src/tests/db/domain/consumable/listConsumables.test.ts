import type { TConsumable } from "@wrs/contract/consumable";
import { afterAll, beforeAll, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";

const LOWER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000341";
const HIGHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000342";
const OLDEST_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000346";
const LATE_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000343";
const EARLY_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000344";
const TIED_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000345";

const EARLIER = "2026-01-01T00:00:00Z";
const LATER = "2026-02-01T00:00:00Z";

const PRODUCTS = [
  { id: LATE_PRODUCT_ID, name: "Late", createdAt: LATER },
  { id: TIED_PRODUCT_ID, name: "Tied", createdAt: EARLIER },
  { id: EARLY_PRODUCT_ID, name: "Early", createdAt: EARLIER },
];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let listed: TConsumable[];

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  await insertConsumable({ db, id: HIGHER_ID, name: "Seal" });
  await insertConsumable({ db, id: LOWER_ID, name: "Cap" });

  await db.insertInto("consumables").values({ id: OLDEST_ID, name: "Zinc", unit: "pc", kind: "general", created_at: "2025-01-01T00:00:00Z" }).execute();

  for (const { id, name, createdAt } of PRODUCTS) {
    await db.insertInto("products").values({ id, name, kind: "refill", created_at: createdAt, updated_at: createdAt }).execute();
    await db.insertInto("product_usages").values({ product_id: id, consumable_id: LOWER_ID, qty_per_unit: 1 }).execute();
  }

  const cookies = await logInCookies({ app, username: "owner" });
  const response = await postRpc({ app, cookies, fn: "list_consumables" });
  listed = response.json<TConsumable[]>();
});

afterAll(async () => {
  await seeded.close();
});

test("consumables created at one instant come back by id", () => {
  const ids = listed.map(({ id }) => id).filter((id) => id === LOWER_ID || id === HIGHER_ID);

  expect(ids).toEqual([LOWER_ID, HIGHER_ID]);
});

test("consumables come back by creation time, not by name", () => {
  const ids = listed.map(({ id }) => id).filter((id) => [OLDEST_ID, LOWER_ID, HIGHER_ID].includes(id));

  expect(ids).toEqual([OLDEST_ID, LOWER_ID, HIGHER_ID]);
});

test("usages come back by product creation, then product id", () => {
  const consumable = listed.find(({ id }) => id === LOWER_ID);

  expect(consumable?.usages.map(({ productId }) => productId)).toEqual([EARLY_PRODUCT_ID, TIED_PRODUCT_ID, LATE_PRODUCT_ID]);
});

test("a consumable with no entries has nothing on hand", () => {
  const consumable = listed.find(({ id }) => id === HIGHER_ID);

  expect(consumable?.onHand).toBe(0);
});
