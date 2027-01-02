import type { TWalkInSaleBody, TWalkInSaleQuoteBody } from "@wrs/contract/sale";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdCustomer } from "../../support/holdCustomer.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { sendWhileHeld } from "../../support/sendWhileHeld.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

let counter: Awaited<ReturnType<typeof openCounter>>;

const quote = (body: TWalkInSaleQuoteBody) => postRpc({ app: counter.app, cookies: counter.owner.cookies, fn: "quote_walk_in_sale", payload: { body } });

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a quote and its save give the same numbers, and the quote writes nothing", async () => {
  const { app, db, owner, roundId, slimId } = counter;
  const customerId = await insertBuyer({ db });
  await insertDepositEntry({ db, customerId, amount: 25_000 });
  await fillStation({ db, containerType: "round", full: 1 });
  await fillStation({ db, containerType: "slim", full: 2 });

  await db
    .insertInto("customer_prices")
    .values({ customer_id: customerId, product_id: slimId, amount: 2700, effective_from: "2026-01-01T00:00:00Z" })
    .execute();

  const body: TWalkInSaleBody = {
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(slimId, { qty: 3, borrowed: 2 }), toSaleLine(roundId, { qty: 2, borrowed: 1 })],
  };
  const before = await countCounterRows(db);

  const response = await quote({ ...body, depositMethod: "cash" });

  const after = await countCounterRows(db);
  const quoted = response.json();

  expect(quoted).toEqual({
    lines: [
      { productId: slimId, productName: "Counter slim", qty: 3, borrowed: 2, returned: 0, unitPrice: 2700, lineTotal: 8100 },
      { productId: roundId, productName: "Counter round", qty: 2, borrowed: 1, returned: 0, unitPrice: 3500, lineTotal: 7000 },
    ],
    amount: 15_100,
    depositDue: 25_000,
    depositLines: [{ containerType: "slim", qty: 2, amount: 25_000 }],
    blockReason: null,
  });

  expect(after).toEqual(before);

  const refusal = await postRpc({ app, cookies: owner.cookies, fn: "create_walk_in_sale", payload: { body } });

  const saved = await postRpc({
    app,
    cookies: owner.cookies,
    fn: "create_walk_in_sale",
    payload: { body: { ...body, deposit: { method: "cash", lines: quoted.depositLines } } },
  });

  const { id, amount, lines } = saved.json();
  const deposits = await db.selectFrom("deposit_entries").select(["container_type as containerType", "qty", "amount"]).where("ref_id", "=", id).execute();

  const toPrices = (sold: { productId: string; unitPrice: number }[]) => new Map(sold.map(({ productId, unitPrice }) => [productId, unitPrice]));
  expect(refusal.json()).toMatchObject({ code: "deposit.required", details: { depositDue: quoted.depositDue, collected: 0 } });
  expect(amount).toBe(quoted.amount);
  expect(toPrices(lines)).toEqual(toPrices(quoted.lines));
  expect(deposits).toEqual(quoted.depositLines);
});

test("a quote needs no open drawer and no container at the station", async () => {
  const { db, roundId } = counter;

  await db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-01-01T00:00:00Z") })
    .where("closed_at", "is", null)
    .execute();

  const customerId = await insertBuyer({ db, isWaived: true });

  const response = await quote({ customerId, paymentType: "cash", lines: [toSaleLine(roundId, { borrowed: 1 })] });

  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ blockReason: null });
});

test("a deposit method pays the whole deposit in a quote, also beside a deposit that is too low", async () => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });

  const body: TWalkInSaleQuoteBody = {
    customerId,
    paymentType: "cash",
    lines: [toSaleLine(roundId, { borrowed: 1 })],
    deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 1 }] },
  };

  const low = await quote(body);
  const paid = await quote({ ...body, depositMethod: "cash" });

  expect(low.json()).toMatchObject({ depositDue: 20_000, blockReason: { code: "deposit.required" } });
  expect(paid.json()).toMatchObject({ depositDue: 20_000, blockReason: null });
});

test("a quote waits for a change of its customer", async () => {
  const { db, boxId } = counter;
  const customerId = await insertBuyer({ db });
  const held = await holdCustomer({ db, id: customerId });

  const { isWaiting, response } = await sendWhileHeld({ db, held, send: () => quote({ customerId, paymentType: "cash", lines: [toSaleLine(boxId)] }) });

  expect(isWaiting).toBe(true);
  expect(response.statusCode).toBe(200);
});

test("a file below 0 is due again, and fails on a type without a deposit", async () => {
  const { db, boxId } = counter;
  const customerId = await insertBuyer({ db });
  await insertDepositEntry({ db, customerId, amount: 300, kind: "refunded" });
  const body: TWalkInSaleQuoteBody = { customerId, paymentType: "cash", lines: [toSaleLine(boxId)] };

  const due = await quote(body);
  await db.updateTable("container_types").set({ deposit_amount: 0 }).where("code", "=", "round").execute();
  const failed = await quote(body);
  await db.updateTable("container_types").set({ deposit_amount: 20_000 }).where("code", "=", "round").execute();

  expect(due.json()).toMatchObject({ depositDue: 300, depositLines: [{ containerType: "round", qty: 1, amount: 300 }] });
  expect(failed.statusCode).toBe(500);
});
