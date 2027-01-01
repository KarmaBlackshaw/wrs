import type { TCustomerType } from "@wrs/contract/pricing";
import { priceFor as priceForRows } from "@wrs/contract/rules/priceFor";
import { sql, type Kysely } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { describe, expect, inject, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { priceFor } from "../../../../domain/pricing/priceFor.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { openOwnDb } from "../../support/openOwnDb.ts";
import { AT, PRICE_FOR_EXAMPLES } from "./priceForExamples.ts";

const PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000201";
const OTHER_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000202";
const THIRD_PRODUCT_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000203";
const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000211";
const OTHER_CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000212";
const LINE_IDS = [PRODUCT_ID, OTHER_PRODUCT_ID, THIRD_PRODUCT_ID];
const EARLIER = "2030-01-01T00:00:00.000Z";

type TExample = (typeof PRICE_FOR_EXAMPLES)[number];
type TInsertExample = { db: Kysely<TDatabase>; example: TExample };

const insertNeverCounted = async (db: Kysely<TDatabase>) => {
  await insertProduct({ db, id: OTHER_PRODUCT_ID, name: "Never counted" });
  await insertCustomer({ db, id: OTHER_CUSTOMER_ID, customerType: "wholesale" });
  await db.insertInto("prices").values({ product_id: OTHER_PRODUCT_ID, amount: 1, effective_from: EARLIER }).execute();
  await db.insertInto("price_tiers").values({ product_id: OTHER_PRODUCT_ID, customer_type: null, min_qty: 2, amount: 1, effective_from: EARLIER }).execute();

  await db
    .insertInto("customer_prices")
    .values([
      { customer_id: CUSTOMER_ID, product_id: OTHER_PRODUCT_ID, amount: 1, effective_from: EARLIER },
      { customer_id: OTHER_CUSTOMER_ID, product_id: PRODUCT_ID, amount: 1, effective_from: EARLIER },
    ])
    .execute();
};

const insertExample = async ({ db, example: { prices, tiers, specials, customerType } }: TInsertExample) => {
  await insertProduct({ db, id: PRODUCT_ID, name: "Priced" });
  await insertCustomer({ db, id: CUSTOMER_ID, customerType });
  await insertNeverCounted(db);

  for (const { amount, effectiveFrom } of prices) {
    await db.insertInto("prices").values({ product_id: PRODUCT_ID, amount, effective_from: effectiveFrom }).execute();
  }

  for (const { customerType: audience, minQty, amount, effectiveFrom } of tiers) {
    await db
      .insertInto("price_tiers")
      .values({ product_id: PRODUCT_ID, customer_type: audience, min_qty: minQty, amount, effective_from: effectiveFrom })
      .execute();
  }

  for (const { amount, effectiveFrom } of specials) {
    await db.insertInto("customer_prices").values({ customer_id: CUSTOMER_ID, product_id: PRODUCT_ID, amount, effective_from: effectiveFrom }).execute();
  }
};

const openExample = async ({ url, example }: { url: string; example: TExample }) => {
  const db = openOwnDb(url);
  const held = await holdTransaction(db);
  await insertExample({ db: held, example });

  return held;
};

describe("priceFor", () => {
  test.each(PRICE_FOR_EXAMPLES)("$name", async (example) => {
    const { prices, tiers, specials, customerType, qty, expected } = example;
    const customerId = customerType === undefined ? null : CUSTOMER_ID;
    const node = await openExample({ url: inject("nodeUrl"), example });
    const oracle = await openExample({ url: inject("oracleUrl"), example });

    const answered = await node
      .selectNoFrom(priceFor({ productId: sql.val(PRODUCT_ID), customerId, qty: sql.val(qty), at: new Date(AT) }).as("price"))
      .executeTakeFirstOrThrow();

    const old = await sql<{ price: number | null }>`
      select app.price_for(${PRODUCT_ID}::uuid, ${customerId}::uuid, ${qty}::integer, ${AT}::timestamptz) as price
    `.execute(oracle);
    const calculated = priceForRows({ prices, tiers, specials, customerType, qty, at: AT });

    const server = answered.price;
    const contract = calculated ?? null;
    const oldSql = old.rows[0]?.price;
    expect({ server, contract, oldSql }).toEqual({ server: expected, contract: expected, oldSql: expected });
  });
});

const openLines = async () => {
  const held = await holdTransaction(openOwnDb(inject("nodeUrl")));
  await insertCustomer({ db: held, id: CUSTOMER_ID });
  await insertProduct({ db: held, id: PRODUCT_ID, name: "First line" });
  await insertProduct({ db: held, id: OTHER_PRODUCT_ID, name: "Second line" });
  await insertProduct({ db: held, id: THIRD_PRODUCT_ID, name: "Unpriced line" });

  await held
    .insertInto("prices")
    .values([
      { product_id: PRODUCT_ID, amount: 3500, effective_from: EARLIER },
      { product_id: OTHER_PRODUCT_ID, amount: 2000, effective_from: EARLIER },
    ])
    .execute();

  await held
    .insertInto("price_tiers")
    .values([
      { product_id: PRODUCT_ID, customer_type: null, min_qty: 2, amount: 3000, effective_from: EARLIER },
      { product_id: OTHER_PRODUCT_ID, customer_type: null, min_qty: 5, amount: 1000, effective_from: EARLIER },
      { product_id: THIRD_PRODUCT_ID, customer_type: null, min_qty: 2, amount: 500, effective_from: EARLIER },
    ])
    .execute();

  return held;
};

describe("priceFor inside a larger select", () => {
  const selectLines = (db: Kysely<TDatabase>) =>
    db
      .selectFrom("products as line")
      .select((eb) => [
        "line.id",
        priceFor({ productId: eb.ref("line.id"), customerId: null, qty: sql.val(2), at: new Date(AT) }).as("price"),
        eb.fn.coalesce(priceFor({ productId: eb.ref("line.id"), customerId: null, qty: sql.lit(1), at: new Date(AT) }), sql.lit(0)).as("singlePrice"),
      ])
      .where("line.id", "in", LINE_IDS)
      .orderBy("line.id");

  const expected = [
    { id: PRODUCT_ID, price: 3000, singlePrice: 3500 },
    { id: OTHER_PRODUCT_ID, price: 2000, singlePrice: 2000 },
    { id: THIRD_PRODUCT_ID, price: null, singlePrice: 0 },
  ];

  test("prices each line from its own product", async () => {
    const held = await openLines();

    const lines = await selectLines(held).execute();

    expect(lines).toEqual(expected);
  });

  test("prices each line of a JSON list from its own product", async () => {
    const held = await openLines();

    const { lines } = await held.selectNoFrom(jsonArrayFrom(selectLines(held)).as("lines")).executeTakeFirstOrThrow();

    expect(lines).toEqual(expected);
  });
});

describe("priceFor for a pending customer", () => {
  test("uses the tier of the audience", async () => {
    const held = await openLines();
    await insertCustomer({ db: held, id: OTHER_CUSTOMER_ID, customerType: "wholesale", status: "pending" });

    await held
      .insertInto("price_tiers")
      .values({ product_id: PRODUCT_ID, customer_type: "wholesale", min_qty: 1, amount: 2500, effective_from: EARLIER })
      .execute();

    const answered = await held
      .selectNoFrom(priceFor({ productId: sql.val(PRODUCT_ID), customerId: OTHER_CUSTOMER_ID, qty: sql.val(1), at: new Date(AT) }).as("price"))
      .executeTakeFirstOrThrow();

    expect(answered.price).toBe(2500);
  });
});

describe("priceFor after the audience of a customer changes", () => {
  test("moves the tier price and keeps the own price", async () => {
    const held = await openLines();

    await held
      .insertInto("price_tiers")
      .values({ product_id: PRODUCT_ID, customer_type: "wholesale", min_qty: 1, amount: 2500, effective_from: EARLIER })
      .execute();

    await held
      .insertInto("customer_prices")
      .values({ customer_id: CUSTOMER_ID, product_id: OTHER_PRODUCT_ID, amount: 1800, effective_from: EARLIER })
      .execute();

    const readAs = async (customerType: TCustomerType) => {
      await held.updateTable("customers").set({ customer_type: customerType }).where("id", "=", CUSTOMER_ID).execute();

      const lines = await held
        .selectFrom("products as line")
        .select((eb) => priceFor({ productId: eb.ref("line.id"), customerId: CUSTOMER_ID, qty: sql.val(1), at: new Date(AT) }).as("price"))
        .where("line.id", "in", [PRODUCT_ID, OTHER_PRODUCT_ID])
        .orderBy("line.id")
        .execute();

      return lines.map(({ price }) => price);
    };

    const asRetail = await readAs("retail");
    const asWholesale = await readAs("wholesale");
    const asRetailAgain = await readAs("retail");

    expect({ asRetail, asWholesale, asRetailAgain }).toEqual({
      asRetail: [3500, 1800],
      asWholesale: [2500, 1800],
      asRetailAgain: [3500, 1800],
    });
  });
});
