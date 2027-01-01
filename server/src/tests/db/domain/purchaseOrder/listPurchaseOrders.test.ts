import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertPurchaseOrder } from "../../support/insertPurchaseOrder.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const SUPPLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000531";
const ORDER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000532";
const CONSUMABLE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000533";
const LINE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000000534";

const HUGE_LINE_TOTAL = 21_474_836_467_852_516;

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  const ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertSupplier({ db, id: SUPPLIER_ID, name: "Huge Supplier" });
  await insertConsumable({ db, id: CONSUMABLE_ID, name: "Huge cap" });

  await insertPurchaseOrder({
    db,
    id: ORDER_ID,
    supplierId: SUPPLIER_ID,
    createdBy: ownerId,
    status: "received",
    lines: [{ id: LINE_ID, consumableId: CONSUMABLE_ID, qty: 9_999_999.999, unitCost: 2_147_483_647 }],
  });

  const receiptId = randomUUID();

  await db
    .insertInto("purchase_receipts")
    .values({ id: receiptId, purchase_order_id: ORDER_ID, received_by: ownerId, created_at: "2026-01-02T00:00:00Z" })
    .execute();

  await db
    .insertInto("purchase_receipt_lines")
    .values({
      id: randomUUID(),
      purchase_receipt_id: receiptId,
      purchase_order_line_id: LINE_ID,
      qty: 9_999_999.999,
      unit_cost: 2_147_483_647,
      created_at: "2026-01-02T00:00:00Z",
    })
    .execute();
});

afterAll(async () => {
  await seeded.close();
});

test("an order above the largest safe number is still listed and opened", async () => {
  const listed = await postRpc({ app: seeded.app, cookies, fn: "list_purchase_orders", payload: { query: { supplierId: SUPPLIER_ID } } });
  const opened = await postRpc({ app: seeded.app, cookies, fn: "get_purchase_order", payload: { id: ORDER_ID } });

  const totals = { total: HUGE_LINE_TOTAL, receivedTotal: HUGE_LINE_TOTAL };
  expect(listed.statusCode).toBe(200);
  expect(listed.json()).toMatchObject({ total: 1, items: [totals] });
  expect(opened.statusCode).toBe(200);
  expect(opened.json()).toMatchObject({ ...totals, lines: [{ lineTotal: HUGE_LINE_TOTAL }], receipts: [{ lines: [{ total: HUGE_LINE_TOTAL }] }] });
});
