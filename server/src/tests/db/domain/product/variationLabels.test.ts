import type { TProductVariationCreate } from "@wrs/contract/product";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { holdProduct } from "../../support/holdProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000071";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const addVariation = (label: string) => {
  const body: TProductVariationCreate = { label, price: 2500 };

  return postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_variation", payload: { product_id: PRODUCT_ID, body } });
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  await insertProduct({ db, id: PRODUCT_ID, name: "Water" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

afterAll(async () => {
  await seeded.close();
});

describe("two variations added to one product at the same time", () => {
  test("only one gets a label that differs in case and spaces alone", async () => {
    const { db } = seeded;
    const held = await holdProduct({ db, id: PRODUCT_ID });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => addVariation("1L"), second: () => addVariation(" 1l ") });

    const stored = await db.selectFrom("products").select("variation_label as label").where("parent_id", "=", PRODUCT_ID).execute();
    const [, refused] = responses;
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
    expect(refused.json()).toMatchObject({ message: "This product already has a variation with that label.", details: { field: "label" } });
    expect(stored).toEqual([{ label: "1L" }]);
  });
});
