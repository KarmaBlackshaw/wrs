import type { TWalkInSaleBody, TWalkInSaleQuoteBody } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from "vitest";
import { createWalkInSale } from "../../../../domain/walkInSale/createWalkInSale.ts";
import { quoteWalkInSale } from "../../../../domain/walkInSale/quoteWalkInSale.ts";
import { fillStation } from "../../support/fillStation.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertContainerLoan } from "../../support/insertContainerLoan.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertPricedProduct } from "../../support/insertPricedProduct.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { runHandler } from "../../support/runHandler.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const EARLIER = "2026-01-01T00:00:00Z";
const NOW = new Date("2026-06-30T17:00:00.000Z");

let counter: Awaited<ReturnType<typeof openCounter>>;

const sell = (body: TWalkInSaleBody) => postRpc({ app: counter.app, cookies: counter.owner.cookies, fn: "create_walk_in_sale", payload: { body } });

const quote = async (body: TWalkInSaleBody) => {
  const response = await postRpc({ app: counter.app, cookies: counter.owner.cookies, fn: "quote_walk_in_sale", payload: { body } });

  return response.json();
};

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  await resetCounter(counter);
  await fillStation({ db: counter.db, containerType: "round", full: 9 });
  await fillStation({ db: counter.db, containerType: "slim", full: 9 });
});

afterAll(async () => {
  await counter.close();
});

test.each([
  { name: "exactly at the limit", creditLimit: 3500, isAllowed: true },
  { name: "one centavo over the limit", creditLimit: 3499, isAllowed: false },
])("credit $name", async ({ creditLimit, isAllowed }) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true, creditLimit });
  const body: TWalkInSaleBody = { customerId, paymentType: "credit", lines: [toSaleLine(roundId)] };
  const message = "This would put the customer over their credit limit.";

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted.blockReason).toEqual(isAllowed ? null : { code: "credit.over_limit", message });
  expect(response.statusCode).toBe(isAllowed ? 200 : 422);

  if (!isAllowed) {
    expect(response.json()).toEqual({ code: "credit.over_limit", message, details: { customerId, amount: 3500, creditBalance: 0, creditLimit } });
  }
});

test("the balance adds charges, credit sales and corrections, takes off payments and skips voided ones", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true });
  const row = { db, customerId, createdAt: EARLIER };
  await insertDelivery({ ...row, amount: 20_000 });
  await insertDelivery({ ...row, amount: 30_000, voidedAt: EARLIER });
  await insertDelivery({ ...row, amount: 30_000, paymentType: "cash" });
  await insertWalkInSale({ ...row, amount: 30_000 });
  await insertWalkInSale({ ...row, amount: 30_000, voidedAt: EARLIER });
  await insertCreditAdjustment({ ...row, amount: 501 });
  await insertPayment({ ...row, amount: 4000 });
  await insertPayment({ ...row, amount: 9000, voidedAt: EARLIER });

  const response = await sell({ customerId, paymentType: "credit", lines: [toSaleLine(roundId)] });

  expect(response.json()).toMatchObject({ code: "credit.over_limit", details: { creditBalance: 46_501, creditLimit: 50_000 } });
});

test("a cash sale does not look at credit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });

  const response = await sell({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { qty: 100 })] });

  expect(response.statusCode).toBe(200);
});

test("credit without any limit is refused, and an own limit does not need the default", async () => {
  const { db, roundId } = counter;
  const defaultId = await insertBuyer({ db, isCreditEnabled: true });
  const ownId = await insertBuyer({ db, isCreditEnabled: true, creditLimit: 3500 });
  const settings = await db.deleteFrom("settings").where("key", "=", "customer.creditLimit").returning(["key", "value", "effective_from"]).execute();

  onTestFinished(async () => {
    await db
      .insertInto("settings")
      .values(settings.map(({ key, value, effective_from }) => ({ key, effective_from, value: JSON.stringify(value) })))
      .execute();
  });

  const withoutLimit = await sell({ customerId: defaultId, paymentType: "credit", lines: [toSaleLine(roundId)] });
  const withOwnLimit = await sell({ customerId: ownId, paymentType: "credit", lines: [toSaleLine(roundId)] });

  expect(withoutLimit.json()).toMatchObject({ code: "setting.not_set", message: "The default credit limit is not set.", details: { creditLimit: null } });
  expect(withOwnLimit.statusCode).toBe(200);
});

test("credit that is off comes before a missing deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  const body: TWalkInSaleBody = { customerId, paymentType: "credit", lines: [toSaleLine(roundId, { borrowed: 1 })] };

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted).toMatchObject({ depositDue: 20_000, blockReason: { code: "credit.not_enabled", message: "Credit is not enabled for this customer." } });
  expect(response.json()).toMatchObject({ code: "credit.not_enabled", details: { customerId, amount: 3500 } });
});

test("a payment by e-wallet does not look at credit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  const body: TWalkInSaleBody = { customerId, paymentType: "e_wallet", lines: [toSaleLine(roundId)] };

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted).toMatchObject({ blockReason: null });
  expect(response.statusCode).toBe(200);
});

test("a credit sale that the limit allows still needs the deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true });
  const body: TWalkInSaleBody = { customerId, paymentType: "credit", lines: [toSaleLine(roundId, { borrowed: 1 })] };

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted).toMatchObject({ blockReason: { code: "deposit.required" } });
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "deposit.required", details: { depositDue: 20_000, collected: 0 } });
});

test("a deposit paid with a credit sale does not use the credit limit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true, creditLimit: 3500 });

  const response = await sell({
    customerId,
    paymentType: "credit",
    lines: [toSaleLine(roundId, { borrowed: 1 })],
    deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 20_000 }] },
  });

  expect(response.statusCode).toBe(200);
});

test("a credit amount above the integer limit answers the credit violation", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true });
  const productId = await insertPricedProduct({ db, name: "Costly", amount: 2_147_483_647 });
  const body: TWalkInSaleBody = { customerId, paymentType: "credit", lines: [toSaleLine(productId, { qty: 2 })] };

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted).toMatchObject({ amount: 4_294_967_294, blockReason: { code: "credit.over_limit" } });
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "credit.over_limit", details: { amount: 4_294_967_294 } });
});

test.each([
  { name: "missing", collected: undefined, isAllowed: false },
  { name: "one centavo low", collected: 19_999, isAllowed: false },
  { name: "exact", collected: 20_000, isAllowed: true },
  { name: "too high", collected: 20_001, isAllowed: true },
])("a deposit that is $name", async ({ collected, isAllowed }) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });

  const body: TWalkInSaleBody = {
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(roundId, { borrowed: 1 })],
    deposit: collected === undefined ? undefined : { method: "cash", lines: [{ containerType: "round", qty: 1, amount: collected }] },
  };
  const message = "Collect the container deposit first.";

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted.blockReason).toEqual(isAllowed ? null : { code: "deposit.required", message });
  expect(response.statusCode).toBe(isAllowed ? 200 : 422);

  if (!isAllowed) {
    expect(response.json()).toEqual({ code: "deposit.required", message, details: { depositDue: 20_000, collected: collected ?? 0 } });
  }
});

test("the deposit of every lent type is due together", async () => {
  const { db, roundId, slimId } = counter;
  const customerId = await insertBuyer({ db });

  const response = await sell({
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(roundId, { borrowed: 1 }), toSaleLine(slimId, { borrowed: 1 })],
    deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 34_999 }] },
  });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "deposit.required", details: { depositDue: 35_000, collected: 34_999 } });
});

test("a deposit method does not pay the deposit of a save", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  const body: TWalkInSaleQuoteBody = { customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })], depositMethod: "cash" };

  const response = await sell(body);

  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ code: "deposit.required", details: { depositDue: 20_000, collected: 0 } });
});

test("a container returned above what is held does not pay for another type", async () => {
  const { db, roundId, slimId } = counter;
  const customerId = await insertBuyer({ db });

  const quoted = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { returned: 1 }), toSaleLine(slimId, { borrowed: 1 })] });

  expect(quoted).toMatchObject({ depositDue: 15_000, depositLines: [{ containerType: "slim", qty: 1, amount: 15_000 }] });
});

test("all deposit lines together pay the deposit, of any type", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });

  const response = await sell({
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(roundId, { borrowed: 1 })],
    deposit: {
      method: "cash",
      lines: [
        { containerType: "slim", qty: 1, amount: 15_000 },
        { containerType: "round", qty: 1, amount: 5000 },
      ],
    },
  });

  expect(response.statusCode).toBe(200);
});

test.each([
  { name: "a collected one counts", kind: "collected", depositDue: 13_000 },
  { name: "a refunded one is taken off", kind: "refunded", depositDue: 27_000 },
  { name: "a forfeited one is taken off", kind: "forfeited", depositDue: 27_000 },
  { name: "a waived one does not count", kind: "waived", depositDue: 20_000 },
] as const)("the deposit on file: $name", async ({ kind, depositDue }) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  await insertDepositEntry({ db, customerId, amount: 7000, kind });

  const quoted = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] });

  expect(quoted).toMatchObject({ depositDue });
});

test("containers the customer already holds need their deposit when he borrows again, and not when he only buys", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 2, isFull: false });
  await insertDepositEntry({ db, customerId, amount: 20_000 });

  const lending = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] });
  const buying = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId)] });
  const swapping = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1, returned: 2 })] });

  expect(lending).toMatchObject({
    depositDue: 40_000,
    depositLines: [{ containerType: "round", qty: 2, amount: 40_000 }],
    blockReason: { code: "deposit.required" },
  });

  expect(buying).toMatchObject({ depositDue: 20_000, blockReason: null });
  expect(swapping).toMatchObject({ depositDue: 0, depositLines: [], blockReason: null });
});

test("two lines of one type add up for the deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  const twinId = await insertPricedProduct({ db, name: "Deposit twin", amount: 100, containerType: "round" });

  const quoted = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 }), toSaleLine(twinId, { borrowed: 1 })] });

  expect(quoted).toMatchObject({ depositDue: 40_000 });
});

test("a waived customer borrows without a deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isWaived: true });
  const body: TWalkInSaleBody = { customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] };

  const quoted = await quote(body);
  const response = await sell(body);

  expect(quoted).toMatchObject({ depositDue: 0, depositLines: [], blockReason: null });
  expect(response.statusCode).toBe(200);
});

test("the price follows the special price, the quantity and the customer type at the time of the call", async () => {
  const { db, owner } = counter;
  const customerId = await insertBuyer({ db });
  const specialId = await insertBuyer({ db });
  const productId = await insertPricedProduct({ db, name: "Tiered", amount: 1000 });

  await db
    .insertInto("price_tiers")
    .values([
      { product_id: productId, customer_type: null, min_qty: 5, amount: 900, effective_from: EARLIER },
      { product_id: productId, customer_type: "wholesale", min_qty: 1, amount: 700, effective_from: EARLIER },
    ])
    .execute();

  await db
    .insertInto("customer_prices")
    .values([
      { customer_id: specialId, product_id: productId, amount: 1200, effective_from: NOW },
      { customer_id: specialId, product_id: productId, amount: 1, effective_from: new Date(NOW.getTime() + 1) },
    ])
    .execute();

  const readPrices = async (buyerId: string | undefined, qty: number) => {
    const body: TWalkInSaleBody = { customerId: buyerId, paymentType: "cash", lines: [toSaleLine(productId, { qty })] };
    const quoted = await runHandler({ db, actorId: owner.id, now: NOW, run: (ctx) => quoteWalkInSale(ctx, { body }) });
    const saved = await runHandler({ db, actorId: owner.id, now: NOW, run: (ctx) => createWalkInSale(ctx, { body }) });

    return [quoted.lines[0]?.unitPrice, quoted.amount, saved.lines[0]?.unitPrice, saved.amount];
  };

  const plain = await readPrices(undefined, 4);
  const bulk = await readPrices(customerId, 5);
  const special = await readPrices(specialId, 5);
  await db.updateTable("customers").set({ customer_type: "wholesale" }).where("id", "=", customerId).execute();
  const wholesale = await readPrices(customerId, 5);

  expect({ plain, bulk, special, wholesale }).toEqual({
    plain: [1000, 4000, 1000, 4000],
    bulk: [900, 4500, 900, 4500],
    special: [1200, 6000, 1200, 6000],
    wholesale: [700, 3500, 700, 3500],
  });
});
