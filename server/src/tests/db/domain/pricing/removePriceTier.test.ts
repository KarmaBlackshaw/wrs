import type { TPriceTierRemove, TPriceTierSet } from "@wrs/contract/pricing";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdProduct } from "../../support/holdProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000221";

const EARLIER = "2020-01-01T00:00:00.000Z";
const LATER = "2021-01-01T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const post = (fn: "set_price_tier" | "remove_price_tier", body: TPriceTierSet | TPriceTierRemove) =>
  postRpc({ app: seeded.app, cookies: ownerCookies, fn, payload: { product_id: PRODUCT_ID, body } });

const set = (amount: number) => post("set_price_tier", { minQty: 10, amount, effectiveFrom: LATER });

const remove = () => post("remove_price_tier", { minQty: 10, effectiveFrom: LATER });

const toStored = (amount: number | null, effectiveFrom: string) => ({ amount, effectiveFrom: new Date(effectiveFrom) });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  await insertProduct({ db, id: PRODUCT_ID, name: "Ice" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("price_tiers").where("product_id", "=", PRODUCT_ID).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("two changes of one tier at the same time", () => {
  test.each([
    {
      outcome: "the first version of a tier removed",
      existing: [],
      first: () => set(2000),
      second: remove,
      stored: [toStored(null, LATER)],
    },
    {
      outcome: "the set amount when the removal came first",
      existing: [{ amount: 3000, effectiveFrom: EARLIER }],
      first: remove,
      second: () => set(2000),
      stored: [toStored(3000, EARLIER), toStored(2000, LATER)],
    },
    {
      outcome: "one row for two sets of one instant",
      existing: [],
      first: () => set(2000),
      second: () => set(2500),
      stored: [toStored(2500, LATER)],
    },
  ])("leave $outcome", async ({ existing, first, second, stored }) => {
    const { db } = seeded;

    for (const { amount, effectiveFrom } of existing) {
      await db.insertInto("price_tiers").values({ product_id: PRODUCT_ID, min_qty: 10, amount, effective_from: effectiveFrom }).execute();
    }

    const held = await holdProduct({ db, id: PRODUCT_ID });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first, second });

    const rows = await db
      .selectFrom("price_tiers")
      .select(["amount", "effective_from as effectiveFrom"])
      .where("product_id", "=", PRODUCT_ID)
      .orderBy("effective_from")
      .execute();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(rows).toEqual(stored);
  });
});
