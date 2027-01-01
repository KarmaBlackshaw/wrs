import type { TContainerReturnBody } from "@wrs/contract/container";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { commitContainerReturn } from "../../../../domain/containerReturn/commitContainerReturn.ts";
import { addDepositInsertFailure } from "../../support/addDepositInsertFailure.ts";
import { countCounterRows } from "../../support/countCounterRows.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertContainerLoan } from "../../support/insertContainerLoan.ts";
import { openCounter } from "../../support/openCounter.ts";
import { postRpc } from "../../support/postRpc.ts";
import { resetCounter } from "../../support/resetCounter.ts";
import { runHandler } from "../../support/runHandler.ts";

const NOW = new Date("2026-06-30T17:00:00.123Z");
const UNKNOWN_ID = "abcdef00-0b0d-4c1e-9d3a-5f0000000001";

let counter: Awaited<ReturnType<typeof openCounter>>;
let drawers: Awaited<ReturnType<typeof resetCounter>>;

const takeBack = (body: TContainerReturnBody) =>
  postRpc({ app: counter.app, cookies: counter.owner.cookies, fn: "commit_container_return", payload: { body } });

const readRefunds = (customerId: string) =>
  counter.db
    .selectFrom("deposit_entries")
    .select(["container_type", "qty", "amount"])
    .where("customer_id", "=", customerId)
    .where("ref_type", "=", "container_return")
    .orderBy("container_type")
    .execute();

beforeAll(async () => {
  counter = await openCounter();
});

beforeEach(async () => {
  drawers = await resetCounter(counter);
});

afterAll(async () => {
  await counter.close();
});

test("a return stores one empty movement and one cash refund per type, with one reference and the call time", async () => {
  const { db, owner } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 2 });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 1, isFull: false });
  await insertDepositEntry({ db, customerId, amount: 40_000 });
  await insertDepositEntry({ db, customerId, amount: 9000, containerType: "slim" });

  const lines: TContainerReturnBody["lines"] = [
    { containerType: "slim", qty: 1 },
    { containerType: "round", qty: 2 },
  ];

  const result = await runHandler({ db, actorId: owner.id, now: NOW, run: (ctx) => commitContainerReturn(ctx, { body: { customerId, lines } }) });

  const movements = await db
    .selectFrom("container_movements")
    .select(["type", "container_type", "qty", "full", "from_location", "to_location", "customer_id", "rider_id", "created_by", "created_at", "ref_id"])
    .where("ref_type", "=", "container_return")
    .orderBy("container_type")
    .execute();

  const refunds = await db
    .selectFrom("deposit_entries")
    .select(["container_type", "qty", "amount", "kind", "method", "drawer_session_id", "trip_id", "created_by", "created_at", "ref_id"])
    .where("customer_id", "=", customerId)
    .where("ref_type", "=", "container_return")
    .orderBy("container_type")
    .execute();

  const refId = movements[0]?.ref_id;
  const common = { created_by: owner.id, created_at: NOW, ref_id: refId };
  const moved = { ...common, type: "returned", full: false, from_location: "customer", to_location: "station", customer_id: customerId, rider_id: null };
  const refunded = { ...common, kind: "refunded", method: "cash", drawer_session_id: drawers.ownerDrawerId, trip_id: null };

  expect(result).toEqual({
    lines: [
      { containerType: "slim", qty: 1, refund: 9000 },
      { containerType: "round", qty: 2, refund: 40_000 },
    ],
    refund: 49_000,
    depositOnFile: 49_000,
    isWaived: false,
  });

  expect(refId).toBeTruthy();

  expect(movements).toEqual([
    { ...moved, container_type: "round", qty: 2 },
    { ...moved, container_type: "slim", qty: 1 },
  ]);

  expect(refunds).toEqual([
    { ...refunded, container_type: "round", qty: 2, amount: 40_000 },
    { ...refunded, container_type: "slim", qty: 1, amount: 9000 },
  ]);
});

test("a type without a refund gets no deposit row", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertContainerLoan({ db, customerId, containerType: "slim", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 500, containerType: "slim" });

  const response = await takeBack({
    customerId,
    lines: [
      { containerType: "round", qty: 1 },
      { containerType: "slim", qty: 1 },
    ],
  });

  const refunds = await readRefunds(customerId);
  expect(response.statusCode).toBe(200);
  expect(refunds).toEqual([{ container_type: "slim", qty: 1, amount: 500 }]);
});

test("a waived customer gets nothing back", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db, isWaived: true });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 20_000 });

  const response = await takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] });

  const refunds = await readRefunds(customerId);
  expect(response.json()).toMatchObject({ refund: 0, depositOnFile: 20_000, isWaived: true });
  expect(refunds).toEqual([]);
});

test("a return whose refund cannot be written leaves nothing behind", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  await insertDepositEntry({ db, customerId, amount: 20_000 });
  const before = await countCounterRows(db);
  await addDepositInsertFailure(db);

  const response = await takeBack({ customerId, lines: [{ containerType: "round", qty: 1 }] });

  const after = await countCounterRows(db);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
});

test("a second line above what is held refuses the whole return", async () => {
  const { db } = counter;
  const customerId = await insertBuyer({ db });
  await insertContainerLoan({ db, customerId, containerType: "round", qty: 1 });
  const before = await countCounterRows(db);

  const response = await takeBack({
    customerId,
    lines: [
      { containerType: "round", qty: 1 },
      { containerType: "slim", qty: 1 },
    ],
  });

  const after = await countCounterRows(db);
  expect(response.statusCode).toBe(422);
  expect(response.json()).toMatchObject({ details: { containerType: "slim", held: 0 } });
  expect(after).toEqual(before);
});

test("a closed drawer comes before every check of the body", async () => {
  await counter.db.updateTable("drawer_sessions").set({ closed_at: NOW }).where("id", "=", drawers.ownerDrawerId).execute();

  const response = await takeBack({
    customerId: UNKNOWN_ID,
    lines: [
      { containerType: "round", qty: 1 },
      { containerType: "round", qty: 1 },
    ],
  });

  expect(response.statusCode).toBe(409);
  expect(response.json()).toMatchObject({ code: "drawer.not_open", message: "Open your drawer first." });
});
