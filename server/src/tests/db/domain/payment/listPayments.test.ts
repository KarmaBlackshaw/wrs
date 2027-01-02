import { randomUUID } from "node:crypto";
import type { TPaymentListQuery } from "@wrs/contract/payment";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { listPayments } from "../../../../domain/payment/listPayments.ts";
import { insertBuyer } from "../../support/insertBuyer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const CREATED_AT = "2026-03-02T00:00:00.000Z";

const toId = (n: number) => `00000000-0000-4000-b600-00000000000${n}`;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let cashierId: string;
let riderId: string;
let customerId: string;

const list = (query: TPaymentListQuery = {}) => runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => listPayments(ctx, { query }) });

const listIds = async (query?: TPaymentListQuery) => {
  const { items } = await list(query);

  return items.map(({ id }) => id);
};

const addCustomer = async () => {
  const { db } = seeded;
  const id = await insertBuyer({ db });
  await db.updateTable("customers").set({ first_name: "Lita", last_name: "Ramos" }).where("id", "=", id).execute();

  return id;
};

const addPayment = (id: string, createdAt = CREATED_AT, payer = customerId) =>
  insertPayment({
    db: seeded.db,
    id,
    customerId: payer,
    amount: 100,
    createdAt,
    method: "cash",
    source: "owner",
    collectedBy: ownerId,
  });

const readUpdatedAt = async (id: string) => {
  const row = await seeded.db.selectFrom("payments").select("updated_at").where("id", "=", id).executeTakeFirstOrThrow();

  return row.updated_at.toISOString();
};

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
});

beforeEach(async () => {
  await seeded.db.deleteFrom("payments").execute();
  customerId = await addCustomer();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("each payment has its names, place and times, and a voided one stays in the list", async () => {
  const { db } = seeded;
  const tripId = randomUUID();
  const drawerSessionId = randomUUID();
  await insertTrip({ db, id: tripId, riderId, status: "returned", loadedAt: "2026-03-01T00:00:00.000Z" });
  await insertDrawerSession({ db, id: drawerSessionId, cashierId, closedAt: "2026-03-01T10:00:00.000Z" });

  await insertPayment({
    db,
    id: toId(1),
    customerId,
    amount: 300,
    method: "e_wallet",
    source: "trip",
    tripId,
    collectedBy: riderId,
    createdAt: "2026-03-02T00:00:00.007Z",
    voidedAt: "2026-03-03T04:05:06.007Z",
  });

  await insertPayment({
    db,
    id: toId(2),
    customerId,
    amount: 200,
    method: "cash",
    source: "drawer",
    drawerSessionId,
    collectedBy: cashierId,
    createdAt: "2026-03-01T00:00:00.005Z",
  });

  const page = await list();

  const firstUpdatedAt = await readUpdatedAt(toId(1));
  const secondUpdatedAt = await readUpdatedAt(toId(2));

  expect(page).toEqual({
    items: [
      {
        id: toId(1),
        customerId,
        customerName: "Lita Ramos",
        amount: 300,
        method: "e_wallet",
        source: "trip",
        tripId,
        drawerSessionId: null,
        collectedBy: riderId,
        byName: "Mario Cruz",
        voidedAt: "2026-03-03T04:05:06.007Z",
        createdAt: "2026-03-02T00:00:00.007Z",
        updatedAt: firstUpdatedAt,
      },
      {
        id: toId(2),
        customerId,
        customerName: "Lita Ramos",
        amount: 200,
        method: "cash",
        source: "drawer",
        tripId: null,
        drawerSessionId,
        collectedBy: cashierId,
        byName: "Ligaya Santos",
        voidedAt: null,
        createdAt: "2026-03-01T00:00:00.005Z",
        updatedAt: secondUpdatedAt,
      },
    ],
    total: 2,
    page: 1,
    pageSize: 25,
  });
});

test("the newest comes first, and equal times go by id from the highest", async () => {
  await addPayment(toId(2), "2026-03-02T00:00:00.000Z");
  await addPayment(toId(3), "2026-03-02T00:00:00.000Z");
  await addPayment(toId(1), "2026-03-03T00:00:00.000Z");
  await addPayment(toId(4), "2026-03-01T00:00:00.000Z");

  const ids = await listIds();

  expect(ids).toEqual([toId(1), toId(3), toId(2), toId(4)]);
});

test("the customer filter leaves out the payment of another customer", async () => {
  const otherId = await addCustomer();
  await addPayment(toId(1));
  await addPayment(toId(2), CREATED_AT, otherId);

  const filtered = await list({ customerId });
  const ids = await listIds();

  expect(filtered.items.map(({ id }) => id)).toEqual([toId(1)]);
  expect(filtered.total).toBe(1);
  expect(ids).toEqual([toId(2), toId(1)]);
});

test("the search text changes nothing", async () => {
  await addPayment(toId(1));

  const page = await list({ q: "nobody has this name" });

  expect(page.items.map(({ id }) => id)).toEqual([toId(1)]);
  expect(page.total).toBe(1);
});

test("each page has its part and the total, also past the end", async () => {
  await addPayment(toId(1));
  await addPayment(toId(2));
  await addPayment(toId(3));

  const first = await list({ page: 1, pageSize: 2 });
  const second = await list({ page: 2, pageSize: 2 });
  const third = await list({ page: 3, pageSize: 2 });

  expect(first.items.map(({ id }) => id)).toEqual([toId(3), toId(2)]);
  expect(second.items.map(({ id }) => id)).toEqual([toId(1)]);
  expect(second).toMatchObject({ total: 3, page: 2, pageSize: 2 });
  expect(third).toEqual({ items: [], total: 3, page: 3, pageSize: 2 });
});

test("an unknown customer gives an empty page", async () => {
  await addPayment(toId(1));

  const page = await list({ customerId: randomUUID() });

  expect(page).toEqual({ items: [], total: 0, page: 1, pageSize: 25 });
});

test("equal times go by id from the highest, whatever the order they were saved in", async () => {
  await addPayment(toId(2));
  await addPayment(toId(5));
  await addPayment(toId(3));
  await addPayment(toId(4));

  const ids = await listIds();

  expect(ids).toEqual([toId(5), toId(4), toId(3), toId(2)]);
});
