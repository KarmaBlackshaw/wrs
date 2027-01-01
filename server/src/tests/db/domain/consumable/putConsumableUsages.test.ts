import type { TUsagesPutBody } from "@wrs/contract/consumable";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdConsumable } from "../../support/holdConsumable.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000301";
const FIRST_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000302";
const SECOND_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000303";
const THIRD_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000304";
const INACTIVE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000305";
const UNKNOWN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000399";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const put = (usages: TUsagesPutBody["usages"]) =>
  postRpc({ app: seeded.app, cookies: ownerCookies, fn: "put_consumable_usages", payload: { id: CONSUMABLE_ID, body: { usages } } });

const readUsages = () =>
  seeded.db
    .selectFrom("product_usages")
    .select(["product_id as productId", "qty_per_unit as qty"])
    .where("consumable_id", "=", CONSUMABLE_ID)
    .orderBy("product_id")
    .execute();

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Cap" });
  await insertProduct({ db, id: FIRST_ID, name: "First" });
  await insertProduct({ db, id: SECOND_ID, name: "Second" });
  await insertProduct({ db, id: THIRD_ID, name: "Third" });
  await insertProduct({ db, id: INACTIVE_ID, name: "Retired" });
  await db.updateTable("products").set({ active: false }).where("id", "=", INACTIVE_ID).execute();
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("product_usages").where("consumable_id", "=", CONSUMABLE_ID).execute();
  await seeded.db.insertInto("product_usages").values({ product_id: FIRST_ID, consumable_id: CONSUMABLE_ID, qty_per_unit: 1 }).execute();
});

afterAll(async () => {
  await seeded.close();
});

test("two lists saved at the same moment leave exactly the second list", async () => {
  const held = await holdConsumable({ db: seeded.db, id: CONSUMABLE_ID });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: seeded.db,
    held,
    first: () =>
      put([
        { productId: FIRST_ID, qty: 2 },
        { productId: SECOND_ID, qty: 3 },
      ]),
    second: () => put([{ productId: THIRD_ID, qty: 4 }]),
  });

  const stored = await readUsages();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(stored).toEqual([{ productId: THIRD_ID, qty: 4 }]);
});

test("a list with an unknown product is refused and leaves the old list", async () => {
  const response = await put([
    { productId: SECOND_ID, qty: 2 },
    { productId: UNKNOWN_ID, qty: 3 },
  ]);

  const stored = await readUsages();
  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "reference.not_found", message: "Product not found.", details: { field: "usages.1.productId" } });
  expect(stored).toEqual([{ productId: FIRST_ID, qty: 1 }]);
});

test("an inactive product is accepted", async () => {
  const response = await put([{ productId: INACTIVE_ID, qty: 2 }]);

  const stored = await readUsages();
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ usages: [{ productId: INACTIVE_ID, productName: "Retired", qty: 2 }] });
  expect(stored).toEqual([{ productId: INACTIVE_ID, qty: 2 }]);
});

test("a product id in capitals is accepted", async () => {
  const response = await put([{ productId: SECOND_ID.toUpperCase(), qty: 2 }]);

  const stored = await readUsages();
  expect(response.statusCode).toBe(200);
  expect(stored).toEqual([{ productId: SECOND_ID, qty: 2 }]);
});

test("one product in lower and upper case is a repeat", async () => {
  const response = await put([
    { productId: SECOND_ID, qty: 2 },
    { productId: SECOND_ID.toUpperCase(), qty: 3 },
  ]);

  const stored = await readUsages();
  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ code: "validation", message: "Each product can appear only once.", details: { field: "usages" } });
  expect(stored).toEqual([{ productId: FIRST_ID, qty: 1 }]);
});
