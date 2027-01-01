import type { TCustomerPriceRemove, TCustomerPriceSet } from "@wrs/contract/pricing";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000241";
const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000242";

const EARLIER = "2020-01-01T00:00:00.000Z";
const LATER = "2021-01-01T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerCookies: Record<string, string>;

const post = (fn: "set_customer_price" | "remove_customer_price", body: TCustomerPriceSet | TCustomerPriceRemove) =>
  postRpc({ app: seeded.app, cookies: ownerCookies, fn, payload: { customer_id: CUSTOMER_ID, body } });

const set = () => post("set_customer_price", { productId: PRODUCT_ID, amount: 2000, effectiveFrom: LATER });

const remove = () => post("remove_customer_price", { productId: PRODUCT_ID, effectiveFrom: LATER });

const toStored = (amount: number | null, effectiveFrom: string) => ({ amount, effectiveFrom: new Date(effectiveFrom) });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;

  await insertProduct({ db, id: PRODUCT_ID, name: "Ice" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  ownerCookies = await logInCookies({ app, username: "owner" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("customer_prices").where("customer_id", "=", CUSTOMER_ID).execute();
});

afterAll(async () => {
  await seeded.close();
});

describe("two changes of one customer price at the same time", () => {
  test.each([
    { outcome: "the first price removed", existing: [], first: set, second: remove, stored: [toStored(null, LATER)] },
    {
      outcome: "the set amount when the removal came first",
      existing: [{ amount: 3000, effectiveFrom: EARLIER }],
      first: remove,
      second: set,
      stored: [toStored(3000, EARLIER), toStored(2000, LATER)],
    },
  ])("leave $outcome", async ({ existing, first, second, stored }) => {
    const { db } = seeded;

    for (const { amount, effectiveFrom } of existing) {
      await db.insertInto("customer_prices").values({ customer_id: CUSTOMER_ID, product_id: PRODUCT_ID, amount, effective_from: effectiveFrom }).execute();
    }

    const held = await holdCustomer({ db, id: CUSTOMER_ID });

    const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first, second });

    const rows = await db
      .selectFrom("customer_prices")
      .select(["amount", "effective_from as effectiveFrom"])
      .where("customer_id", "=", CUSTOMER_ID)
      .orderBy("effective_from")
      .execute();
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(rows).toEqual(stored);
  });
});
