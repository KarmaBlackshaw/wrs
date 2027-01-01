import type { TPriceCreate } from "@wrs/contract/product";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdProduct } from "../../support/holdProduct.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000074";

const EARLIER = "2020-01-01T00:00:00.000Z";
const LATER = "2021-01-01T00:00:00.000Z";
const UPCOMING = { amount: 9000, effectiveFrom: "2999-01-01T00:00:00.000Z" };

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const create = (body: TPriceCreate) => postRpc({ app: seeded.app, cookies: ownerCookies, fn: "create_price", payload: { product_id: PRODUCT_ID, body } });

const readPrices = () =>
  seeded.db.selectFrom("prices").select(["amount", "effective_from as effectiveFrom"]).where("product_id", "=", PRODUCT_ID).orderBy("effective_from").execute();

const toStored = ({ amount, effectiveFrom }: TPriceCreate) => ({ amount, effectiveFrom: new Date(effectiveFrom) });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  await insertProduct({ db, id: PRODUCT_ID, name: "Ice" });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  const { db } = seeded;
  await db.deleteFrom("prices").where("product_id", "=", PRODUCT_ID).execute();

  await db.insertInto("prices").values({ product_id: PRODUCT_ID, amount: UPCOMING.amount, effective_from: UPCOMING.effectiveFrom }).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("two prices set for one product at the same time", () => {
  test.each([
    {
      outcome: "one row with the second amount for the same instant",
      first: { amount: 2000, effectiveFrom: LATER },
      second: { amount: 2500, effectiveFrom: LATER },
      prices: [{ amount: 2500, effectiveFrom: LATER }],
    },
    {
      outcome: "two rows for different instants",
      first: { amount: 2000, effectiveFrom: EARLIER },
      second: { amount: 2500, effectiveFrom: LATER },
      prices: [
        { amount: 2000, effectiveFrom: EARLIER },
        { amount: 2500, effectiveFrom: LATER },
      ],
    },
  ])("leave $outcome", async ({ first, second, prices }) => {
    const { app, db } = seeded;
    const held = await holdProduct({ db, id: PRODUCT_ID });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => create(first), second: () => create(second) });

    const stored = await readPrices();
    const listed = await postRpc({ app, cookies: ownerCookies, fn: "list_products" });
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(stored).toEqual([...prices, UPCOMING].map(toStored));
    expect(listed.json()).toContainEqual(expect.objectContaining({ id: PRODUCT_ID, currentPrice: 2500, upcomingPrices: [UPCOMING] }));
  });
});
