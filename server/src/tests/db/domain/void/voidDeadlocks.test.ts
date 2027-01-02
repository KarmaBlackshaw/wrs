import type { TWalkInSaleBody } from "@wrs/contract/sale";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { drawerBreakdown } from "../../../../domain/drawer/drawerBreakdown.ts";
import { clearTrips } from "../../support/clearTrips.ts";
import { fillStation } from "../../support/fillStation.ts";
import { holdContainerType } from "../../support/holdContainerType.ts";
import { holdDrawer } from "../../support/holdDrawer.ts";
import { holdEmployee } from "../../support/holdEmployee.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postAtCounter } from "../../support/postAtCounter.ts";
import { postRpc, type TPostRpcCall } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { toSaleLine } from "../../support/toSaleLine.ts";

const OWNER_ROLE_ID = "00000000-0000-4000-a000-000000000001";

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;

const asOwner = (call: TPostRpcCall) => postRpc({ app: counter.app, cookies: counter.owner.cookies, ...call });

const asCashier = (call: TPostRpcCall) => postAtCounter({ app: counter.app, cookies: counter.cashier.cookies, ...call });

const createVoid = (refId: string, send = asCashier) =>
  send({ fn: "create_void", payload: { body: { refType: "walk_in_sale", refId, reason: "Wrong item" } } });

const sendSale = (send: typeof asOwner, body: TWalkInSaleBody) => send({ fn: "create_walk_in_sale", payload: { body } });

const sell = async (lines: TWalkInSaleBody["lines"], { send = asCashier, customerId }: { send?: typeof asOwner; customerId?: string } = {}) => {
  const buyerId = customerId ?? (await insertBuyer({ db: counter.db, isWaived: true }));
  const response = await sendSale(send, { customerId: buyerId, paymentType: "cash", lines });
  expect(response.statusCode).toBe(200);
  const saleId: string = response.json().id;

  return saleId;
};

const closeCashierDrawer = () =>
  counter.db
    .updateTable("drawer_sessions")
    .set({ closed_at: new Date("2026-02-01T00:00:00Z") })
    .where("id", "=", drawers.cashierDrawerId)
    .execute();

const moveFirst = (saleId: string, containerType: string) =>
  counter.db
    .updateTable("container_movements")
    .set({ created_at: new Date("2026-01-01T00:00:00Z") })
    .where("ref_id", "=", saleId)
    .where("container_type", "=", containerType)
    .execute();

const readVoided = async (...saleIds: string[]) => {
  const rows = await counter.db.selectFrom("walk_in_sales").select("voided_at").where("id", "in", saleIds).execute();

  return rows.map(({ voided_at }) => voided_at !== null);
};

beforeAll(async () => {
  counter = await openCounter();
  await counter.db.insertInto("role_permissions").values({ role_id: OWNER_ROLE_ID, permission: "trips.drive" }).execute();
});

beforeEach(async () => {
  const { db } = counter;
  await clearTrips(db);
  drawers = await resetCounter(counter);
  await fillStation({ db, containerType: "round", full: 40 });
  await fillStation({ db, containerType: "slim", full: 7 });
});

afterAll(async () => {
  await counter.close();
});

test.each([
  { drawer: "the same drawer", voider: "cashier", seller: "cashier", isSaleDrawerClosed: false, heldAt: "drawer", isVoidFirst: true },
  { drawer: "the same drawer", voider: "cashier", seller: "cashier", isSaleDrawerClosed: false, heldAt: "drawer", isVoidFirst: false },
  { drawer: "the same drawer", voider: "cashier", seller: "cashier", isSaleDrawerClosed: false, heldAt: "type", isVoidFirst: true },
  { drawer: "the same drawer", voider: "cashier", seller: "cashier", isSaleDrawerClosed: false, heldAt: "type", isVoidFirst: false },
  { drawer: "another drawer", voider: "cashier", seller: "owner", isSaleDrawerClosed: false, heldAt: "type", isVoidFirst: true },
  { drawer: "another drawer", voider: "cashier", seller: "owner", isSaleDrawerClosed: false, heldAt: "type", isVoidFirst: false },
  { drawer: "the drawer that pays the refund", voider: "owner", seller: "owner", isSaleDrawerClosed: true, heldAt: "type", isVoidFirst: true },
  { drawer: "the drawer that pays the refund", voider: "owner", seller: "owner", isSaleDrawerClosed: true, heldAt: "type", isVoidFirst: false },
])(
  "a void beside a sale to the same customer at $drawer, held at the $heldAt, void first $isVoidFirst",
  async ({ voider, seller, isSaleDrawerClosed, heldAt, isVoidFirst }) => {
    const { db, roundId } = counter;
    const customerId = await insertBuyer({ db, isWaived: true });
    const lines = [toSaleLine(roundId, { borrowed: 1 })];
    const saleId = await sell(lines, { customerId });

    if (isSaleDrawerClosed) {
      await closeCashierDrawer();
    }

    const held = heldAt === "drawer" ? await holdDrawer({ db, id: drawers.cashierDrawerId }) : await holdContainerType({ db, code: "round", mode: "update" });

    const request = () => createVoid(saleId, voider === "owner" ? asOwner : asCashier);
    const sale = () => sendSale(seller === "owner" ? asOwner : asCashier, { customerId, paymentType: "cash", lines });

    const { areWaiting, responses } = await sendTwoWhileHeld({
      db,
      held,
      first: isVoidFirst ? request : sale,
      second: isVoidFirst ? sale : request,
    });

    const voided = await readVoided(saleId);
    expect(areWaiting).toEqual([true, true]);
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect(voided).toEqual([true]);
  }
);

test.each([
  { name: "asks for the void", isApproval: false, types: "the one type of the sale" },
  { name: "asks for the void", isApproval: false, types: "the second of two types" },
  { name: "approves the void", isApproval: true, types: "the one type of the sale" },
  { name: "approves the void", isApproval: true, types: "the second of two types" },
])("a person who $name and is loaded out with $types at the same time does not deadlock", async ({ isApproval, types }) => {
  const { app, db, owner, roundId, slimId } = counter;
  const qty = isApproval ? 15 : 1;
  const hasTwoTypes = types === "the second of two types";
  const slimLines = hasTwoTypes ? [toSaleLine(slimId, { borrowed: 1 })] : [];
  const saleId = await sell([toSaleLine(roundId, { qty, borrowed: 1 }), ...slimLines]);
  await moveFirst(saleId, "slim");

  if (isApproval) {
    await createVoid(saleId);
  }

  const pending = await db.selectFrom("voids").select("id").where("ref_id", "=", saleId).executeTakeFirst();
  const held = await holdEmployee({ db, id: owner.id });

  const decide = () => (isApproval ? postRpc({ app, cookies: owner.cookies, fn: "approve_void", payload: { id: pending?.id } }) : createVoid(saleId, asOwner));

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => asOwner({ fn: "load_out_trip", payload: { body: { riderId: owner.id, lines: [{ productId: roundId, loaded: 1 }] } } }),
    second: decide,
  });

  const voided = await readVoided(saleId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(voided).toEqual([true]);
});

test("two voids whose refunds come from the same drawer are both paid by it", async () => {
  const { db, roundId, boxId } = counter;
  const firstId = await sell([toSaleLine(roundId)]);
  const secondId = await sell([toSaleLine(boxId)]);

  await closeCashierDrawer();

  const held = await holdDrawer({ db, id: drawers.ownerDrawerId });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => createVoid(firstId),
    second: () => createVoid(secondId, asOwner),
  });

  const refunds = await db
    .selectFrom("void_refunds as r")
    .innerJoin("voids as v", "v.id", "r.void_id")
    .select(["r.amount", "r.drawer_session_id as drawerId"])
    .where("v.ref_id", "in", [firstId, secondId])
    .orderBy("r.amount")
    .execute();

  const { expected } = await db
    .selectFrom(drawerBreakdown(sql.val(drawers.ownerDrawerId)).as("b"))
    .select("b.expected")
    .executeTakeFirstOrThrow();

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);

  expect(refunds).toEqual([
    { amount: 1000, drawerId: drawers.ownerDrawerId },
    { amount: 3500, drawerId: drawers.ownerDrawerId },
  ]);

  expect(expected).toBe(1000 - 3500 - 1000);
});

test("two voids that turn the same two types around in opposite row order are both saved", async () => {
  const { db, roundId, slimId } = counter;
  const lines = [toSaleLine(roundId, { borrowed: 1 }), toSaleLine(slimId, { borrowed: 1 })];
  const firstId = await sell(lines);
  const secondId = await sell(lines, { send: asOwner });
  await moveFirst(firstId, "round");
  await moveFirst(secondId, "slim");
  const held = await holdContainerType({ db, code: "round", mode: "update" });

  const { areWaiting, responses } = await sendTwoWhileHeld({
    db,
    held,
    first: () => createVoid(firstId),
    second: () => createVoid(secondId, asOwner),
  });

  const voided = await readVoided(firstId, secondId);
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(voided).toEqual([true, true]);
});
