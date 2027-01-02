import type { TWalkInSaleBody } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { openCounter } from "../../support/openCounter.ts";
import { passWhileWaiting } from "../../support/passWhileWaiting.ts";
import { postAtCounter } from "../../support/postAtCounter.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;

const asOwner = (call: TPostRpcCall) => postRpc({ app: counter.app, cookies: counter.owner.cookies, ...call });

const sell = (body: TWalkInSaleBody) => asOwner({ fn: "create_walk_in_sale", payload: { body } });

const sellAsCashier = (body: TWalkInSaleBody) =>
  postAtCounter({ app: counter.app, cookies: counter.cashier.cookies, fn: "create_walk_in_sale", payload: { body } });

const countTypes = (...codes: ("round" | "slim")[]) =>
  asOwner({ fn: "create_counts", payload: { body: { counts: codes.map((containerType) => ({ containerType, full: 0, empty: 0 })) } } });

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  drawers = await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a drawer that closes during a sale counts the sale and its deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      sell({
        customerId,
        paymentType: "cash",
        lines: [toSaleLine(roundId, { borrowed: 1 })],
        deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 20_000 }] },
      }),
    second: () => asOwner({ fn: "close_drawer", payload: { body: { countedCash: 24_500 } } }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: 1000 + 3500 + 20_000, variance: 0 });
});

test("the second of two credit sales sees the balance of the first", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isCreditEnabled: true, creditLimit: 8000 });
  await insertCreditAdjustment({ db, customerId, amount: 1001, createdAt: "2026-01-01T00:00:00Z" });
  const body: TWalkInSaleBody = { customerId, paymentType: "credit", lines: [toSaleLine(roundId)] };
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => sell(body), second: () => sellAsCashier(body) });

  const sales = await db.selectFrom("walk_in_sales").select("amount").where("customer_id", "=", customerId).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "credit.over_limit", details: { customerId, amount: 3500, creditBalance: 4501, creditLimit: 8000 } });
  expect(sales).toEqual([{ amount: 3500 }]);
});

test("a price that is saved while the sale waits for the customer does not reach the sale", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  const held = await holdTransaction(db);
  await held.selectFrom("products").select("id").where("id", "=", roundId).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => asOwner({ fn: "set_customer_price", payload: { customer_id: customerId, body: { productId: roundId, amount: 100 } } }),
    second: () => sell({ customerId, paymentType: "cash", lines: [toSaleLine(roundId)] }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ amount: 3500 });
});

test("a waiver that is granted while the sale waits lets it lend without a deposit", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => asOwner({ fn: "set_customer_deposit_waiver", payload: { id: customerId, body: { waived: true } } }),
    second: () => sell({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("the second of two loans sees the station after the first", async () => {
  const { db, roundId } = counter;
  const firstId = await insertBuyer({ db, isWaived: true });
  const secondId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "round", full: 2 });
  const lines = [toSaleLine(roundId, { qty: 3, borrowed: 3, returned: 1 })];
  const held = await holdContainerType({ db, code: "round", mode: "key share" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => sell({ customerId: firstId, paymentType: "cash", lines }),
    second: () => sellAsCashier({ customerId: secondId, paymentType: "cash", lines }),
  });

  const moved = await db.selectFrom("container_movements").select("qty").where("customer_id", "=", secondId).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "container.station_short", details: { containerType: "round", available: 1 } });
  expect(moved).toEqual([]);
});

test("two sales that lend two types in another order are both saved", async () => {
  const { db, roundId, slimId } = counter;
  const firstId = await insertBuyer({ db, isWaived: true });
  const secondId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "round", full: 2 });
  await fillStation({ db, containerType: "slim", full: 2 });
  const round = toSaleLine(roundId, { borrowed: 1 });
  const slim = toSaleLine(slimId, { borrowed: 1 });
  const held = await holdContainerType({ db, code: "slim", mode: "key share" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => sell({ customerId: firstId, paymentType: "cash", lines: [slim, round] }),
    second: () => sellAsCashier({ customerId: secondId, paymentType: "cash", lines: [round, slim] }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a sale locks the types of its deposit before it lends", async () => {
  const { db, slimId } = counter;
  const customerId = await insertBuyer({ db });
  await fillStation({ db, containerType: "slim", full: 1 });
  const held = await holdContainerType({ db, code: "slim", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      sell({
        customerId,
        paymentType: "cash",
        lines: [toSaleLine(slimId, { borrowed: 1 })],
        deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 15_000 }] },
      }),
    second: () => countTypes("round", "slim"),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a sale locks the types it only takes back before the first movement", async () => {
  const { db, roundId, slimId } = counter;
  const customerId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "slim", full: 1 });
  const held = await holdContainerType({ db, code: "slim", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      sell({
        customerId,
        paymentType: "cash",
        lines: [toSaleLine(slimId, { borrowed: 1 }), toSaleLine(roundId, { returned: 1 })],
      }),
    second: () => countTypes("round"),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test.each([
  { name: "takes back", changes: { returned: 1 }, isExpectedToWait: false },
  { name: "lends", changes: { borrowed: 1 }, isExpectedToWait: true },
])("a sale that only $name containers beside another use of the type: waits $isExpectedToWait", async ({ changes, isExpectedToWait }) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdContainerType({ db, code: "round", mode: "key share" });

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () => sell({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, changes)] }),
  });

  expect(isWaiting).toBe(isExpectedToWait);
  expect(response.statusCode).toBe(200);
});

test("a deposit does not wait for another use of its type", async () => {
  const { db, boxId } = counter;
  const customerId = await insertBuyer({ db });
  const held = await holdContainerType({ db, code: "slim", mode: "key share" });

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () =>
      sell({
        customerId,
        paymentType: "cash",
        lines: [toSaleLine(boxId)],
        deposit: { method: "cash", lines: [{ containerType: "slim", qty: 1, amount: 500 }] },
      }),
  });

  expect(isWaiting).toBe(false);
  expect(response.statusCode).toBe(200);
});

test("a sale waits for another use of its drawer", async () => {
  const { db, boxId } = counter;
  const held = await holdTransaction(db);
  await held.selectFrom("drawer_sessions").select("id").where("id", "=", drawers.ownerDrawerId).forKeyShare().execute();

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => sell({ paymentType: "cash", lines: [toSaleLine(boxId)] }) });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});

test("a sale that waits for its drawer does not hold the customer", async () => {
  const { db, boxId } = counter;
  const customerId = await insertBuyer({ db });
  const held = await holdDrawer({ db, id: drawers.ownerDrawerId });

  const { isWaiting, isPassingBlocked, responses } = await passWhileWaiting({
    db,
    held,
    waiting: () => sell({ customerId, paymentType: "cash", lines: [toSaleLine(boxId)] }),
    passing: () => asOwner({ fn: "set_customer_deposit_waiver", payload: { id: customerId, body: { waived: true } } }),
  });

  expect({ isWaiting, isPassingBlocked }).toEqual({ isWaiting: true, isPassingBlocked: false });
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a sale that waits for the customer does not hold a container type", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isWaived: true });
  await fillStation({ db, containerType: "round", full: 1 });
  const held = await holdCustomer({ db, id: customerId });

  const { isWaiting, isPassingBlocked, responses } = await passWhileWaiting({
    db,
    held,
    waiting: () => sell({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] }),
    passing: () => countTypes("round"),
  });

  expect({ isWaiting, isPassingBlocked }).toEqual({ isWaiting: true, isPassingBlocked: false });
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});
