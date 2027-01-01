import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addStockInsertFailure } from "../../support/addStockInsertFailure.ts";
import { countRows } from "../../support/countRows.ts";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertPurchaseOrder } from "../../support/insertPurchaseOrder.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";
import { startTracked } from "../../support/startTracked.ts";
import { waitForLockWait } from "../../support/waitForLockWait.ts";

const WRITTEN_TABLES = ["purchase_receipts", "purchase_receipt_lines", "stock_entries", "container_movements"];

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cookies: Record<string, string>;
let consumableId: string;
const supplierId = randomUUID();
const slimId = randomUUID();
const roundId = randomUUID();

const createOrder = async (items: readonly ({ consumableId: string } | { productId: string })[]) => {
  const id = randomUUID();
  const lines = items.map((item) => ({ ...item, id: randomUUID(), qty: 10, unitCost: 100 }));
  await insertPurchaseOrder({ db: seeded.db, id, supplierId, createdBy: ownerId, status: "ordered", lines });

  return { id, lineIds: lines.map((line) => line.id) };
};

const receive = (id: string, quantities: readonly { lineId: string | undefined; qty: number }[]) =>
  postRpc({ app: seeded.app, cookies, fn: "receive_purchase_order", payload: { id, body: { lines: quantities } } });

const readStored = async (id: string) => {
  const { db } = seeded;
  const order = await db.selectFrom("purchase_orders").select(["status", "closed_at"]).where("id", "=", id).executeTakeFirstOrThrow();
  const counts = await Promise.all(WRITTEN_TABLES.map((table) => countRows({ db, query: `select * from public.${table}` })));

  return { ...order, counts };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertSupplier({ db, id: supplierId, name: "Receiving supplier" });
  await insertProduct({ db, id: slimId, name: "Receiving slim", containerType: "slim" });
  await insertProduct({ db, id: roundId, name: "Receiving round", containerType: "round" });
});

beforeEach(async () => {
  consumableId = randomUUID();
  await insertConsumable({ db: seeded.db, id: consumableId, name: `Cap ${consumableId}` });
});

afterAll(async () => {
  await seeded.close();
});

test("two receivers of one line cannot take more than was ordered", async () => {
  const { db } = seeded;
  const { id, lineIds } = await createOrder([{ consumableId }]);
  const held = await holdTransaction(db);
  await held.selectFrom("purchase_orders").select("id").where("id", "=", id).forUpdate().execute();
  const takeSix = () => receive(id, [{ lineId: lineIds[0], qty: 6 }]);

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: takeSix, second: takeSix });

  const entries = await db.selectFrom("stock_entries").select("qty").where("consumable_id", "=", consumableId).execute();
  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 422]);
  expect(responses[1]?.json()).toMatchObject({ code: "purchase_order.over_receipt", details: { index: 0, remaining: 4 } });
  expect(entries).toEqual([{ qty: 6 }]);
});

test("two orders with two container types in opposite line order both succeed", async () => {
  const { db } = seeded;
  const slimFirst = await createOrder([{ productId: slimId }, { productId: roundId }]);
  const roundFirst = await createOrder([{ productId: roundId }, { productId: slimId }]);
  const held = await holdTransaction(db);
  await held.selectFrom("container_types").select("code").where("code", "in", ["round", "slim"]).forUpdate().execute();

  const receiveBoth = ({ id, lineIds }: typeof slimFirst) =>
    receive(
      id,
      lineIds.map((lineId) => ({ lineId, qty: 1 }))
    );

  const { areWaiting, responses } = await sendTwoWhileHeld({ db, held, first: () => receiveBoth(slimFirst), second: () => receiveBoth(roundFirst) });

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
});

test("locks round before slim", async () => {
  const { db } = seeded;
  const { id, lineIds } = await createOrder([{ productId: slimId }, { productId: roundId }]);
  const held = await holdTransaction(db);
  await held.selectFrom("container_types").select("code").where("code", "=", "round").forUpdate().execute();

  const call = startTracked(() =>
    receive(
      id,
      lineIds.map((lineId) => ({ lineId, qty: 1 }))
    )
  );
  const isWaiting = await waitForLockWait({ db, isSettled: call.isSettled });
  const freeTypes = await db.selectFrom("container_types").select("code").where("code", "=", "slim").forUpdate().skipLocked().execute();
  await held.commit().execute();
  const response = await call.result;

  expect(isWaiting).toBe(true);
  expect(freeTypes).toEqual([{ code: "slim" }]);
  expect(response.statusCode).toBe(200);
});

test("a refused receipt leaves no row and the same status", async () => {
  const { id, lineIds } = await createOrder([{ consumableId }, { productId: slimId }]);
  const before = await readStored(id);

  const response = await receive(id, [
    { lineId: lineIds[0], qty: 1 },
    { lineId: lineIds[1], qty: 11 },
  ]);

  const after = await readStored(id);
  expect(response.statusCode).toBe(422);
  expect(after).toEqual(before);
});

test("a receipt whose stock insert fails leaves no row and the same status", async () => {
  const { id, lineIds } = await createOrder([{ productId: slimId }, { consumableId }]);
  const before = await readStored(id);
  await addStockInsertFailure(seeded.db);

  const response = await receive(
    id,
    lineIds.map((lineId) => ({ lineId, qty: 1 }))
  );

  const after = await readStored(id);
  expect(response.statusCode).toBe(500);
  expect(after).toEqual(before);
});
