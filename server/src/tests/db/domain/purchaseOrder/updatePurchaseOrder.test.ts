import { afterAll, beforeAll, expect, test } from "vitest";
import { holdTransaction } from "../../support/holdTransaction.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertPurchaseOrder } from "../../support/insertPurchaseOrder.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { sendTwoWhileHeld } from "../../support/sendTwoWhileHeld.ts";

const SUPPLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000521";
const ORDER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000522";
const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000523";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

const toLines = (qtys: readonly number[]) => qtys.map((qty) => ({ consumableId: CONSUMABLE_ID, qty, unitCost: 100 }));

const save = (qtys: readonly number[]) =>
  postRpc({ app: seeded.app, cookies, fn: "update_purchase_order", payload: { id: ORDER_ID, body: { lines: toLines(qtys) } } });

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertSupplier({ db, id: SUPPLIER_ID, name: "Saver Supplier" });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Saved cap" });

  await insertPurchaseOrder({
    db,
    id: ORDER_ID,
    supplierId: SUPPLIER_ID,
    createdBy: ownerId,
    lines: [{ consumableId: CONSUMABLE_ID, qty: 9, unitCost: 100 }],
  });
});

afterAll(async () => {
  await seeded.close();
});

test("two savers of one order leave the full set of lines of the second", async () => {
  const held = await holdTransaction(seeded.db);
  await held.selectFrom("purchase_orders").select("id").where("id", "=", ORDER_ID).forUpdate().execute();

  const { areWaiting, responses } = await sendTwoWhileHeld({ db: seeded.db, held, first: () => save([1, 2, 3]), second: () => save([4, 5]) });

  const stored = await seeded.db
    .selectFrom("purchase_order_lines")
    .select(["position", "qty"])
    .where("purchase_order_id", "=", ORDER_ID)
    .orderBy("position")
    .execute();

  expect(areWaiting).toEqual([true, true]);
  expect(responses.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(responses[0]?.json()).toMatchObject({ lineCount: 3, total: 600 });

  expect(stored).toEqual([
    { position: 1, qty: 4 },
    { position: 2, qty: 5 },
  ]);
});
