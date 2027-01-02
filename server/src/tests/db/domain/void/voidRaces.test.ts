import { randomUUID } from "node:crypto";
import type { TVoidRefType } from "@wrs/contract/void";
import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { drawerBreakdown } from "../../../../domain/drawer/drawerBreakdown.ts";
import { addDepositInsertFailure } from "../../support/addDepositInsertFailure.ts";
import { addStockInsertFailure } from "../../support/addStockInsertFailure.ts";
import { clearTrips } from "../../support/clearTrips.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { holdTrip } from "../../support/holdTrip.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { insertVoid } from "../../support/insertVoid.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postAtCounter } from "../../support/postAtCounter.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const ALREADY_VOIDED = { code: "void.already_voided" };
const NOTHING = { isVoided: false, movements: [], stock: [], deposits: [], refunds: [] };

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;
let riderId: string;
let thirdCashierId: string;

const asOwner = (call: TPostRpcCall) => postRpc({ app: counter.app, cookies: counter.owner.cookies, ...call });

const asCashier = (call: TPostRpcCall) => postAtCounter({ app: counter.app, cookies: counter.cashier.cookies, ...call });

const createVoid = (refId: string, { refType = "walk_in_sale", send = asCashier }: { refType?: TVoidRefType; send?: typeof asOwner } = {}) =>
  send({ fn: "create_void", payload: { body: { refType, refId, reason: "Wrong item" } } });

const approve = (id: string) => asOwner({ fn: "approve_void", payload: { id } });

const reject = (id: string) => asOwner({ fn: "reject_void", payload: { id, body: { reason: "Not a mistake" } } });

const closeDrawer = (send: typeof asOwner, countedCash: number) => send({ fn: "close_drawer", payload: { body: { countedCash } } });

const closeBefore = (id: string) =>
  counter.db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-02-01T00:00:00Z") })
    .where("id", "=", id)
    .execute();

const sell = async ({ qty = 1 }: { qty?: number } = {}) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db });

  const response = await asCashier({
    fn: "create_walk_in_sale",
    payload: {
      body: {
        customerId,
        paymentType: "cash",
        lines: [toSaleLine(roundId, { qty, borrowed: 1 })],
        deposit: { method: "cash", lines: [{ containerType: "round", qty: 1, amount: 20_000 }] },
      },
    },
  });

  expect(response.statusCode).toBe(200);
  const saleId: string = response.json().id;

  return { saleId, customerId };
};

const readStatuses = async (refId: string) => {
  const rows = await counter.db.selectFrom("voids").select("status").where("ref_id", "=", refId).orderBy("status").execute();

  return rows.map(({ status }) => status);
};

const readVoidId = async (refId: string) => {
  const { id } = await counter.db.selectFrom("voids").select("id").where("ref_id", "=", refId).executeTakeFirstOrThrow();

  return id;
};

const readReversal = async (refId: string) => {
  const { db } = counter;
  const voidIds = db.selectFrom("voids").select("id").where("ref_id", "=", refId);

  const movements = await db
    .selectFrom("container_movements")
    .select(["qty", "from_location as from", "to_location as to", "rider_id as riderId"])
    .where("ref_type", "=", "void")
    .where("ref_id", "in", voidIds)
    .orderBy("qty")
    .execute();

  const stock = await db.selectFrom("stock_entries").select("qty").where("ref_type", "=", "void").where("ref_id", "in", voidIds).orderBy("qty").execute();

  const deposits = await db
    .selectFrom("deposit_entries")
    .select(["amount", "trip_id as tripId", "drawer_session_id as drawerId"])
    .where("ref_type", "=", "void")
    .where("ref_id", "in", voidIds)
    .execute();

  const refunds = await db.selectFrom("void_refunds").select(["amount", "method", "drawer_session_id as drawerId"]).where("void_id", "in", voidIds).execute();

  return { movements, stock: stock.map(({ qty }) => qty), deposits, refunds };
};

const readSaleState = async (saleId: string) => {
  const sale = await counter.db.selectFrom("walk_in_sales").select("voided_at").where("id", "=", saleId).executeTakeFirstOrThrow();
  const reversal = await readReversal(saleId);

  return { isVoided: sale.voided_at !== null, ...reversal };
};

const toVoidedSale = ({ qty = 1, drawerId = drawers.cashierDrawerId }: { qty?: number; drawerId?: string | null } = {}) => ({
  isVoided: true,
  movements: [{ qty: 1, from: "customer", to: "station", riderId: null }],
  stock: [0.125 * qty, qty],
  deposits: [{ amount: 20_000, tripId: null, drawerId }],
  refunds: [],
});

const readExpected = async (drawerId: string) => {
  const { expected } = await counter.db
    .selectFrom(drawerBreakdown(sql.val(drawerId)).as("b"))
    .select("b.expected")
    .executeTakeFirstOrThrow();

  return expected;
};

const deliver = async (status: "returning" | "returned" = "returning") => {
  const { db, roundId, cashier } = counter;
  await clearTrips(db);
  const customerId = await insertBuyer({ db });

  const tripId = await insertTrip({
    db,
    riderId,
    status,
    drawerSessionId: status === "returned" ? drawers.cashierDrawerId : undefined,
    lines: [{ productId: roundId, loaded: 5 }],
  });

  const deliveryId = await insertTripDelivery({
    db,
    tripId,
    customerId,
    amount: 7000,
    paymentType: "cash",
    lines: [{ productId: roundId, qty: 2, unitPrice: 3500 }],
  });

  const moved = {
    container_type: "round",
    customer_id: customerId,
    rider_id: riderId,
    ref_type: "delivery",
    ref_id: deliveryId,
    created_by: cashier.id,
    created_at: "2026-03-10T02:00:00.000Z",
  };

  await db
    .insertInto("container_movements")
    .values([
      { ...moved, id: randomUUID(), type: "to_customer", qty: 2, full: true, from_location: "rider", to_location: "customer" },
      { ...moved, id: randomUUID(), type: "returned", qty: 1, full: false, from_location: "customer", to_location: "rider" },
    ])
    .execute();

  await insertDepositEntry({ db, customerId, amount: 15_000, tripId, method: "cash", refType: "delivery", refId: deliveryId });

  return { tripId, deliveryId, customerId };
};

beforeAll(async () => {
  counter = await openCounter();
  riderId = await readEmployeeId({ db: counter.db, username: "rider1" });
  thirdCashierId = await readEmployeeId({ db: counter.db, username: "multi" });
});

beforeEach(async () => {
  drawers = await resetCounter(counter);
  await fillStation({ db: counter.db, containerType: "round", full: 5 });
});

afterAll(async () => {
  await counter.close();
});

test.each([
  { name: "applied at once", qty: 1, statuses: ["approved"] },
  { name: "waiting for approval", qty: 15, statuses: ["pending"] },
])("two voids of one sale, $name: one is taken", async ({ qty, statuses }) => {
  const { saleId } = await sell({ qty });
  const other = await sell();
  const held = await holdTransaction(counter.db);
  await held.selectFrom("walk_in_sales").select("id").where("id", "=", saleId).forKeyShare().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: counter.db,
    held,
    first: () => createVoid(saleId),
    second: () => createVoid(saleId, { send: asOwner }),
  });

  const stored = await readStatuses(saleId);
  const sale = await readSaleState(saleId);
  const untouched = await readSaleState(other.saleId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject(ALREADY_VOIDED);
  expect(stored).toEqual(statuses);
  expect(sale).toEqual(statuses[0] === "approved" ? toVoidedSale() : NOTHING);
  expect(untouched).toEqual(NOTHING);
});

test.each([
  { name: "the approval", isApprovalFirst: true, codes: [200, 409] },
  { name: "the new void", isApprovalFirst: false, codes: [409, 200] },
])("a new void beside the approval of a pending one, $name first: one reversal", async ({ isApprovalFirst, codes }) => {
  const { saleId } = await sell({ qty: 15 });
  await createVoid(saleId);
  const voidId = await readVoidId(saleId);
  const held = await holdTransaction(counter.db);
  await held.selectFrom("walk_in_sales").select("id").where("id", "=", saleId).forKeyShare().execute();
  const decide = () => approve(voidId);
  const request = () => createVoid(saleId);

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db: counter.db,
    held,
    first: isApprovalFirst ? decide : request,
    second: isApprovalFirst ? request : decide,
  });

  const stored = await readStatuses(saleId);
  const sale = await readSaleState(saleId);
  const refused = responses.find(({ statusCode }) => statusCode === 409);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual(codes);
  expect(refused?.json()).toMatchObject(ALREADY_VOIDED);
  expect(stored).toEqual(["approved"]);
  expect(sale).toEqual(toVoidedSale({ qty: 15 }));
});

test.each([
  { name: "approve, then approve", first: approve, second: approve, status: "approved", isVoided: true },
  { name: "approve, then reject", first: approve, second: reject, status: "approved", isVoided: true },
  { name: "reject, then approve", first: reject, second: approve, status: "rejected", isVoided: false },
])("$name: the first decision stands", async ({ first, second, status, isVoided }) => {
  const { saleId } = await sell({ qty: 15 });
  await createVoid(saleId);
  const voidId = await readVoidId(saleId);
  const held = await holdTransaction(counter.db);
  await held.selectFrom("voids").select("id").where("id", "=", voidId).forKeyShare().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: counter.db, held, first: () => first(voidId), second: () => second(voidId) });

  const stored = await readStatuses(saleId);
  const sale = await readSaleState(saleId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 409]);
  expect(responses[1]?.json()).toMatchObject({ code: "approval.not_pending", details: { status } });
  expect(stored).toEqual([status]);
  expect(sale).toEqual(isVoided ? toVoidedSale({ qty: 15 }) : NOTHING);
});

test("a void before the close of its drawer is counted out, with no refund row", async () => {
  const { db } = counter;
  const { saleId } = await sell();
  const held = await holdDrawer({ db, id: drawers.cashierDrawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => createVoid(saleId),
    second: () => closeDrawer(asCashier, 0),
  });

  const sale = await readSaleState(saleId);
  const expected = [await readExpected(drawers.cashierDrawerId), await readExpected(drawers.ownerDrawerId)];
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[1]?.json()).toMatchObject({ expectedCash: 0, variance: 0 });
  expect(sale).toEqual(toVoidedSale());
  expect(expected).toEqual([0, 1000]);
});

test.each([
  { name: "another open drawer pays", hasOtherDrawer: true, ownerExpected: 1000 - 20_000 - 3500 },
  { name: "with no open drawer left, none pays", hasOtherDrawer: false, ownerExpected: 1000 },
])("a void after the close of its drawer: $name", async ({ hasOtherDrawer, ownerExpected }) => {
  const { db } = counter;
  const { saleId } = await sell();

  if (!hasOtherDrawer) {
    await closeBefore(drawers.ownerDrawerId);
  }

  const held = await holdDrawer({ db, id: drawers.cashierDrawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => closeDrawer(asCashier, 23_500),
    second: () => createVoid(saleId),
  });

  const sale = await readSaleState(saleId);
  const expected = [await readExpected(drawers.cashierDrawerId), await readExpected(drawers.ownerDrawerId)];
  const drawerId = hasOtherDrawer ? drawers.ownerDrawerId : null;
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[0]?.json()).toMatchObject({ expectedCash: 23_500, variance: 0 });
  expect(sale).toEqual({ ...toVoidedSale({ drawerId }), refunds: [{ amount: 3500, method: "cash", drawerId }] });
  expect(expected).toEqual([20_000, ownerExpected]);
});

test.each([
  { name: "the close of it first: the next open one pays", isCloseFirst: true, expected: [20_000, 1000, 9000 - 23_500] },
  { name: "the void first: it pays and the close counts the refund", isCloseFirst: false, expected: [20_000, 1000 - 23_500, 9000] },
])("the drawer that would pay the refund, $name", async ({ isCloseFirst, expected }) => {
  const { db } = counter;
  const thirdDrawerId = randomUUID();
  await insertDrawerSession({ db, id: thirdDrawerId, cashierId: thirdCashierId, openingCash: 9000 });
  const { saleId } = await sell();
  await closeBefore(drawers.cashierDrawerId);
  const held = await holdDrawer({ db, id: drawers.ownerDrawerId });
  const close = () => closeDrawer(asOwner, 1000);
  const request = () => createVoid(saleId, { send: asOwner });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: isCloseFirst ? close : request,
    second: isCloseFirst ? request : close,
  });

  const sale = await readSaleState(saleId);

  const drawn = [await readExpected(drawers.cashierDrawerId), await readExpected(drawers.ownerDrawerId), await readExpected(thirdDrawerId)];

  const closed = await db.selectFrom("drawer_sessions").select("expected_cash").where("id", "=", drawers.ownerDrawerId).executeTakeFirstOrThrow();
  const drawerId = isCloseFirst ? thirdDrawerId : drawers.ownerDrawerId;
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(sale).toEqual({ ...toVoidedSale({ drawerId }), refunds: [{ amount: 3500, method: "cash", drawerId }] });
  expect(drawn).toEqual(expected);
  expect(closed.expected_cash).toBe(expected[1]);
});

const receive = (tripId: string) =>
  asCashier({
    fn: "receive_trip",
    payload: { id: tripId, body: { lines: [{ productId: counter.roundId, returnedFull: 2, returnedEmpty: 3 }], cashRemitted: 700 } },
  });

test("a void of a delivery before the receive keeps the containers with the rider and the money on the trip", async () => {
  const { db } = counter;
  const { tripId, deliveryId } = await deliver();
  const held = await holdTrip({ db, id: tripId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => createVoid(deliveryId, { refType: "delivery" }),
    second: () => receive(tripId),
  });

  const reversal = await readReversal(deliveryId);
  const expected = [await readExpected(drawers.cashierDrawerId), await readExpected(drawers.ownerDrawerId)];
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);

  expect(reversal).toEqual({
    movements: [
      { qty: 1, from: "rider", to: "customer", riderId },
      { qty: 2, from: "customer", to: "rider", riderId },
    ],
    stock: [],
    deposits: [{ amount: 15_000, tripId, drawerId: null }],
    refunds: [],
  });

  expect(expected).toEqual([700, 1000]);
});

test("a void of a delivery after the receive takes the containers to the station and the money from a drawer", async () => {
  const { db } = counter;
  const { tripId, deliveryId } = await deliver();
  const held = await holdTrip({ db, id: tripId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => receive(tripId),
    second: () => createVoid(deliveryId, { refType: "delivery" }),
  });

  const reversal = await readReversal(deliveryId);
  const expected = [await readExpected(drawers.cashierDrawerId), await readExpected(drawers.ownerDrawerId)];
  const drawerId = drawers.cashierDrawerId;
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);

  expect(reversal).toEqual({
    movements: [
      { qty: 1, from: "station", to: "customer", riderId: null },
      { qty: 2, from: "customer", to: "station", riderId: null },
    ],
    stock: [],
    deposits: [{ amount: 15_000, tripId: null, drawerId }],
    refunds: [{ amount: 7000, method: "cash", drawerId }],
  });

  expect(expected).toEqual([700 - 15_000 - 7000, 1000]);
});

test.each([
  { name: "the void", isVoidFirst: true, expectedFull: 5 },
  { name: "the count", isVoidFirst: false, expectedFull: 4 },
])("a container count beside a void, $name first, expects $expectedFull full", async ({ isVoidFirst, expectedFull }) => {
  const { db } = counter;
  const { saleId } = await sell();
  const held = await holdContainerType({ db, code: "round", mode: "update" });
  const request = () => createVoid(saleId);
  const count = () => asOwner({ fn: "create_counts", payload: { body: { counts: [{ containerType: "round", full: 0, empty: 0 }] } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: isVoidFirst ? request : count,
    second: isVoidFirst ? count : request,
  });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[isVoidFirst ? 1 : 0]?.json()).toMatchObject([{ expectedFull, expectedEmpty: 0 }]);
});

test.each([
  { heldAt: "customer", isVoidFirst: true },
  { heldAt: "customer", isVoidFirst: false },
  { heldAt: "drawer", isVoidFirst: true },
  { heldAt: "drawer", isVoidFirst: false },
])("a void beside a container return of the customer, held at the $heldAt, void first $isVoidFirst", async ({ heldAt, isVoidFirst }) => {
  const { db } = counter;
  const { saleId, customerId } = await sell();
  const isAtDrawer = heldAt === "drawer";
  const held = await holdTransaction(db);

  const row = isAtDrawer
    ? held.selectFrom("drawer_sessions").select("id").where("id", "=", drawers.cashierDrawerId)
    : held.selectFrom("customers").select("id").where("id", "=", customerId);
  await row.forUpdate().execute();
  const returner = isAtDrawer ? asCashier : asOwner;
  const request = () => createVoid(saleId);
  const takeBack = () => returner({ fn: "commit_container_return", payload: { body: { customerId, lines: [{ containerType: "round", qty: 1 }] } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: isVoidFirst ? request : takeBack,
    second: isVoidFirst ? takeBack : request,
  });

  const refunded = await db.selectFrom("deposit_entries").select("ref_type").where("customer_id", "=", customerId).where("kind", "=", "refunded").execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual(isVoidFirst ? [200, 422] : [200, 200]);
  expect(refunded.map(({ ref_type }) => ref_type).toSorted()).toEqual(isVoidFirst ? ["void"] : ["container_return", "void"]);
});

test.each([
  { name: "the void", isVoidFirst: true, codes: [200, 422], payments: 0, ownerExpected: 1000 },
  { name: "the payment", isVoidFirst: false, codes: [200, 200], payments: 1, ownerExpected: 4500 },
])("a void of a credit sale beside a payment of the customer, $name first", async ({ isVoidFirst, codes, payments, ownerExpected }) => {
  const { db, roundId } = counter;
  const customerId = await insertBuyer({ db, isWaived: true, isCreditEnabled: true, creditLimit: 10_000 });

  const sold = await asCashier({
    fn: "create_walk_in_sale",
    payload: { body: { customerId, paymentType: "credit", lines: [toSaleLine(roundId, { borrowed: 1 })] } },
  });

  const held = await holdTransaction(db);
  await held.selectFrom("customers").select("id").where("id", "=", customerId).forUpdate().execute();
  const request = () => createVoid(sold.json().id);
  const pay = () => asOwner({ fn: "create_payment", payload: { body: { customerId, amount: 3500, method: "cash" } } });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: isVoidFirst ? request : pay,
    second: isVoidFirst ? pay : request,
  });

  const paid = await db.selectFrom("payments").select("amount").where("customer_id", "=", customerId).where("voided_at", "is", null).execute();
  const expected = await readExpected(drawers.ownerDrawerId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual(codes);
  expect(paid).toHaveLength(payments);
  expect(expected).toBe(ownerExpected);
});

test.each([
  { write: "stock", plant: addStockInsertFailure, fn: "create_void", qty: 1, statuses: [] },
  { write: "deposit", plant: addDepositInsertFailure, fn: "create_void", qty: 1, statuses: [] },
  { write: "stock", plant: addStockInsertFailure, fn: "approve_void", qty: 15, statuses: ["pending"] },
  { write: "deposit", plant: addDepositInsertFailure, fn: "approve_void", qty: 15, statuses: ["pending"] },
])("a $write row that fails during $fn leaves nothing behind", async ({ plant, fn, qty, statuses }) => {
  const { db } = counter;
  const { saleId } = await sell({ qty });
  const isApproval = fn === "approve_void";

  if (isApproval) {
    await createVoid(saleId);
  }

  await plant(db);

  const response = isApproval ? await approve(await readVoidId(saleId)) : await createVoid(saleId);

  const stored = await readStatuses(saleId);
  const sale = await readSaleState(saleId);
  expect(response.statusCode).toBe(500);
  expect(stored).toEqual(statuses);
  expect(sale).toEqual(NOTHING);
});

type TLock = "void" | "sale" | "saleDrawer" | "delivery" | "trip" | "refundDrawer" | "customer" | "type";

const SCENARIOS: readonly { name: string; record: "sale" | "closedSale" | "delivery"; order: readonly TLock[]; free: readonly TLock[] }[] = [
  { name: "a sale of an open drawer", record: "sale", order: ["void", "sale", "saleDrawer", "customer", "type"], free: ["refundDrawer"] },
  { name: "a sale of a closed drawer", record: "closedSale", order: ["void", "sale", "saleDrawer", "refundDrawer", "customer", "type"], free: [] },
  { name: "a delivery of a received trip", record: "delivery", order: ["void", "delivery", "trip", "refundDrawer", "customer", "type"], free: ["saleDrawer"] },
];

const LOCK_CASES = SCENARIOS.flatMap((scenario) => scenario.order.map((waitsFor, position) => ({ ...scenario, waitsFor, position })));

const addPendingTarget = async (record: "sale" | "closedSale" | "delivery") => {
  const { db } = counter;

  if (record === "delivery") {
    const { tripId, deliveryId, customerId } = await deliver("returned");
    await insertVoid({ db, refType: "delivery", refId: deliveryId, status: "pending" });

    return { refId: deliveryId, tripId, customerId };
  }

  const { saleId, customerId } = await sell();
  await insertVoid({ db, refType: "walk_in_sale", refId: saleId, status: "pending" });

  if (record === "closedSale") {
    await closeBefore(drawers.cashierDrawerId);
  }

  return { refId: saleId, tripId: null, customerId };
};

const toLockRows = ({ voidId, refId, tripId, customerId }: { voidId: string; refId: string; tripId: string | null; customerId: string }) => {
  const drawerRow = (trx: Kysely<TDatabase>, id: string) => trx.selectFrom("drawer_sessions").select("id").where("id", "=", id).forUpdate();

  return {
    void: (trx: Kysely<TDatabase>) => trx.selectFrom("voids").select("id").where("id", "=", voidId).forUpdate(),
    sale: (trx: Kysely<TDatabase>) => trx.selectFrom("walk_in_sales").select("id").where("id", "=", refId).forUpdate(),
    saleDrawer: (trx: Kysely<TDatabase>) => drawerRow(trx, drawers.cashierDrawerId),
    delivery: (trx: Kysely<TDatabase>) => trx.selectFrom("deliveries").select("id").where("id", "=", refId).forUpdate(),
    trip: (trx: Kysely<TDatabase>) => trx.selectFrom("trips").select("id").where("id", "=", tripId).forUpdate(),
    refundDrawer: (trx: Kysely<TDatabase>) => drawerRow(trx, drawers.ownerDrawerId),
    customer: (trx: Kysely<TDatabase>) => trx.selectFrom("customers").select("id").where("id", "=", customerId).forUpdate(),
    type: (trx: Kysely<TDatabase>) => trx.selectFrom("container_types").select("code").where("code", "=", "round").forUpdate(),
  };
};

test.each(LOCK_CASES)(
  "an approval of $name that waits for the $waitsFor holds only the locks before it",
  async ({ record, order, free, waitsFor, position }) => {
    const { db } = counter;
    const target = await addPendingTarget(record);
    const voidId = await readVoidId(target.refId);
    const rows = toLockRows({ voidId, ...target });
    const held = await holdTransaction(db);
    await rows[waitsFor](held).execute();

    const call = startTracked(() => approve(voidId));
    const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
    const taken: TLock[] = [];

    for (const lock of [...order, ...free]) {
      if (lock === waitsFor) {
        continue;
      }

      const unlocked = await rows[lock](db).skipLocked().execute();

      if (unlocked.length === 0) {
        taken.push(lock);
      }
    }

    await held.commit().execute();
    const response = await call.result;

    expect(isWaiting).toBe(true);
    expect(taken).toEqual(order.slice(0, position));
    expect(response.statusCode).toBe(200);
  }
);
