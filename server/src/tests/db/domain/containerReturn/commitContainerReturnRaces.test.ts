import type { TContainerReturnBody } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertContainerLoan } from "../../support/insertContainerLoan.ts";
import { openCounter } from "../../support/openCounter.ts";
import { passWhileWaiting } from "../../support/passWhileWaiting.ts";
import { postAtCounter } from "../../support/postAtCounter.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;

const asOwner = (call: TPostRpcCall) => postRpc({ app: counter.app, cookies: counter.owner.cookies, ...call });

const takeBack = (body: TContainerReturnBody) => asOwner({ fn: "commit_container_return", payload: { body } });

const countRoundAndSlim = () =>
  asOwner({
    fn: "create_counts",
    payload: { body: { counts: (["round", "slim"] as const).map((containerType) => ({ containerType, full: 0, empty: 0 })) } },
  });

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  drawers = await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a drawer that closes during a return counts the refund", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 300 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] }),
    second: () => asOwner({ fn: "close_drawer", payload: { body: { countedCash: 700 } } }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: 1000 - 300, variance: 0 });
});

test("the second of two returns sees what the customer holds after the first", async () => {
  const { app, db, cashier } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 3 });
  await insertDepositEntry({ db, customerId, amount: 60_000 });
  const body: TContainerReturnBody = { customerId, lines: [{ containerType: "round", qty: 2 }] };
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => takeBack(body),
    second: () => postAtCounter({ app, cookies: cashier.cookies, fn: "commit_container_return", payload: { body } }),
  });

  const refunds = await db.selectFrom("deposit_entries").select("amount").where("customer_id", "=", customerId).where("kind", "=", "refunded").execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "validation", details: { containerType: "round", held: 1 } });
  expect(refunds).toEqual([{ amount: 40_000 }]);
});

test("the second of two returns finds only the file that the first one left", async () => {
  const { app, db, cashier } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 2 });
  await insertDepositEntry({ db, customerId, amount: 20_000 });
  const body: TContainerReturnBody = { customerId, lines: [{ containerType: "round", qty: 1 }] };
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => takeBack(body),
    second: () => postAtCounter({ app, cookies: cashier.cookies, fn: "commit_container_return", payload: { body } }),
  });

  const refunds = await db.selectFrom("deposit_entries").select("amount").where("customer_id", "=", customerId).where("kind", "=", "refunded").execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses.map((response) => response.json().refund)).toEqual([20_000, 0]);
  expect(refunds).toEqual([{ amount: 20_000 }]);
});

test("a return sees a deposit waiver that was granted while it waited", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 20_000 });
  const held = await holdCustomer({ db, id: customerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => asOwner({ fn: "set_customer_deposit_waiver", payload: { id: customerId, body: { waived: true } } }),
    second: () => takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] }),
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ refund: 0, isWaived: true });
});

test("a return locks all its types before the first movement", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 1 });
  const held = await holdContainerType({ db, code: "slim", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () =>
      takeBack({
        customerId,
        lines: [
          { containerType: "slim", qty: 1 },
          { containerType: "round", qty: 1 },
        ],
      }),
    second: countRoundAndSlim,
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("a return does not wait for another use of its type", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  const held = await holdContainerType({ db, code: "round", mode: "key share" });

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] }) });

  expect(isWaiting).toBe(false);
  expect(response.statusCode).toBe(200);
});

test("a quote waits for a change of its customer", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  const held = await holdCustomer({ db, id: customerId });

  const { isWaiting, response } = await sendWhileHeld({
    db,
    held,
    send: () => asOwner({ fn: "quote_container_return", payload: { body: { customerId, lines: [{ containerType: "round", qty: 1 }] } } }),
  });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});

test("a return that waits for its drawer does not hold the customer", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  const held = await holdDrawer({ db, id: drawers.ownerDrawerId });

  const { isWaiting, isPassingBlocked, responses } = await passWhileWaiting({
    db,
    held,
    waiting: () => takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] }),
    passing: () => asOwner({ fn: "set_customer_deposit_waiver", payload: { id: customerId, body: { waived: true } } }),
  });

  expect({ isWaiting, isPassingBlocked }).toEqual({ isWaiting: true, isPassingBlocked: false });
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});
