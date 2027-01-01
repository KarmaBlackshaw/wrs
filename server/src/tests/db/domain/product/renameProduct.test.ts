import type { TProductUpdate, TProductVariationCreate } from "@wrs/contract/product";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdProduct } from "../../support/holdProduct.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const PARENT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000072";
const CHILD_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000073";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const rename = () => {
  const body: TProductUpdate = { name: "Spring water" };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "update_product", payload: { id: PARENT_ID, body } });
};

const addVariation = () => {
  const body: TProductVariationCreate = { label: "2L", price: 2500 };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_variation", payload: { product_id: PARENT_ID, body } });
};

const relabelVariation = () => {
  const body: TProductUpdate = { variationLabel: "1 litre" };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "update_product", payload: { id: CHILD_ID, body } });
};

const selectProduct = (id: string) => seeded.db.selectFrom("products").select("id").where("id", "=", id);

const holdVariation = async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("products").select("id").where("id", "=", CHILD_ID).forUpdate().execute();

  return held;
};

beforeAll(async () => {
  seeded = await openSeededApp();
  ownerCookies = await logInCookies({ app: seeded.app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;

  await db
    .deleteFrom("prices")
    .where("product_id", "in", db.selectFrom("products").select("id").where("parent_id", "=", PARENT_ID))
    .execute();

  await db.deleteFrom("products").where("parent_id", "=", PARENT_ID).execute();
  await db.deleteFrom("products").where("id", "=", PARENT_ID).execute();

  await insertProduct({ db, id: PARENT_ID, name: "Water" });
  await insertProduct({ db, id: CHILD_ID, name: "Water - 1L", variationOf: { parentId: PARENT_ID, label: "1L" } });
});

afterAll(async () => {
  await seeded.close();
});

describe("a product renamed while a variation is added", () => {
  test.each([
    { order: "the rename", first: rename, second: addVariation },
    { order: "the new variation", first: addVariation, second: rename },
  ])("every variation carries the new name when $order goes first", async ({ first, second }) => {
    const { db } = seeded;
    const held = await holdProduct({ db, id: PARENT_ID });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first, second });

    const variations = await db.selectFrom("products").select("name").where("parent_id", "=", PARENT_ID).orderBy("variation_label").execute();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(variations).toEqual([{ name: "Spring water - 1L" }, { name: "Spring water - 2L" }]);
  });
});

describe("a product renamed while its variation is relabelled", () => {
  test.each([
    { order: "the rename", first: rename, second: relabelVariation },
    { order: "the relabel", first: relabelVariation, second: rename },
  ])("the variation carries the new name and label when $order goes first", async ({ first, second }) => {
    const { db } = seeded;
    const held = await holdVariation();

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first, second });

    const variations = await db.selectFrom("products").select(["name", "variation_label as label"]).where("parent_id", "=", PARENT_ID).execute();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(variations).toEqual([{ name: "Spring water - 1 litre", label: "1 litre" }]);
  });
});

describe("the lock order of a rename", () => {
  test("the product is already locked while the rename waits for a variation", async () => {
    const { db } = seeded;
    const held = await holdVariation();

    const call = startTracked(rename);
    const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
    const [parentLock] = await Promise.allSettled([selectProduct(PARENT_ID).forKeyShare().noWait().execute()]);
    await held.commit().execute();
    const response = await call.result;

    expect(isWaiting).toBe(true);
    expect(parentLock).toMatchObject({ status: "rejected", reason: { code: "55P03" } });
    expect(response.statusCode).toBe(200);
  });

  test("no variation is locked while the rename waits for the product", async () => {
    const { db } = seeded;
    const held = await holdProduct({ db, id: PARENT_ID });

    const call = startTracked(rename);
    const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
    const [childLock] = await Promise.allSettled([selectProduct(CHILD_ID).forUpdate().noWait().execute()]);
    await held.commit().execute();
    const response = await call.result;

    expect(isWaiting).toBe(true);
    expect(childLock).toMatchObject({ status: "fulfilled", value: [{ id: CHILD_ID }] });
    expect(response.statusCode).toBe(200);
  });
});
