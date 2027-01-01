import { randomUUID } from "node:crypto";
import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertPurchaseOrder } from "../../support/insertPurchaseOrder.ts";
import { insertSupplier } from "../../support/insertSupplier.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

type TStatusFn = "send_purchase_order" | "cancel_purchase_order" | "close_purchase_order" | "receive_purchase_order";
type TStored = { status: TPurchaseOrderStatus; isSent: boolean; isClosed: boolean };

const SENT = { status: "ordered", isSent: true, isClosed: false } as const;
const CANCELLED = { status: "cancelled", isSent: false, isClosed: true } as const;
const CLOSED = { status: "received", isSent: false, isClosed: true } as const;
const PART_RECEIVED = { status: "partly_received", isSent: false, isClosed: false } as const;

const CHANGES: Record<TStatusFn, Partial<Record<TPurchaseOrderStatus, TStored>>> = {
  send_purchase_order: { draft: SENT },
  cancel_purchase_order: { draft: CANCELLED, ordered: CANCELLED },
  close_purchase_order: { partly_received: CLOSED },
  receive_purchase_order: { ordered: PART_RECEIVED, partly_received: PART_RECEIVED },
};

const FUNCTIONS = ["send_purchase_order", "cancel_purchase_order", "close_purchase_order", "receive_purchase_order"] as const;
const STATUSES = ["draft", "ordered", "partly_received", "received", "cancelled"] as const;
const MATRIX = FUNCTIONS.flatMap((fn) => STATUSES.map((status) => ({ fn, status, change: CHANGES[fn][status] })));

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let ownerId: string;
let cookies: Record<string, string>;
const supplierId = randomUUID();
const consumableId = randomUUID();

const readStored = async (id: string): Promise<TStored> => {
  const order = await seeded.db.selectFrom("purchase_orders").select(["status", "ordered_at", "closed_at"]).where("id", "=", id).executeTakeFirstOrThrow();

  return { status: order.status, isSent: order.ordered_at !== null, isClosed: order.closed_at !== null };
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  cookies = await logInCookies({ app, username: "owner" });
  await insertSupplier({ db, id: supplierId, name: "Status supplier" });
  await insertConsumable({ db, id: consumableId, name: "Status cap" });
});

afterAll(async () => {
  await seeded.close();
});

describe("the status matrix", () => {
  test.each(MATRIX)("$fn on a $status order", async ({ fn, status, change }) => {
    const { app, db } = seeded;
    const id = randomUUID();
    const lineId = randomUUID();
    await insertPurchaseOrder({ db, id, supplierId, createdBy: ownerId, status, lines: [{ id: lineId, consumableId, qty: 10, unitCost: 100 }] });
    const body = fn === "receive_purchase_order" ? { lines: [{ lineId, qty: 1 }] } : undefined;

    const response = await postRpc({ app, cookies, fn, payload: { id, body } });

    const stored = await readStored(id);
    expect(response.statusCode).toBe(change ? 200 : 409);
    expect(stored).toEqual(change ?? { status, isSent: false, isClosed: false });
  });
});
