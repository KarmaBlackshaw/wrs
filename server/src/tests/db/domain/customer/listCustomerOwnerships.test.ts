import type { TCustomerOwnershipListQuery } from "@wrs/contract/customer";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listCustomerOwnerships } from "../../../../domain/customer/listCustomerOwnerships.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";
import { runRpc } from "../../support/runRpc.ts";

const SAME_TIME = "2026-06-10T02:00:00Z";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;
let riderId: string;

const toEventId = (n: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f00000017${String(n).padStart(2, "0")}`;

const addEvent = async ({
  id,
  customerId,
  rider = riderId,
  createdAt = SAME_TIME,
  by = ownerId,
}: {
  id: string;
  customerId: string;
  rider?: string | null;
  createdAt?: string;
  by?: string;
}) => {
  await seeded.db
    .insertInto("customer_ownerships")
    .values({ id, customer_id: customerId, event: rider ? "reassigned" : "released", rider_id: rider, by_employee_id: by, created_at: createdAt })
    .execute();
};

const list = ({ id, query = {} }: { id: string; query?: TCustomerOwnershipListQuery }) =>
  runHandler({ db: seeded.db, actorId: ownerId, run: (ctx) => listCustomerOwnerships(ctx, { id, query }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
  riderId = await readEmployeeId({ db: seeded.db, username: "rider1" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("events with the same time come by id, the highest first, also across two pages", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001701";
  await insertCustomer({ db: seeded.db, id: customerId });
  await addEvent({ id: toEventId(12), customerId });
  await addEvent({ id: toEventId(11), customerId });
  await addEvent({ id: toEventId(13), customerId });
  await addEvent({ id: toEventId(19), customerId, createdAt: "2026-06-09T02:00:00Z" });

  const first = await list({ id: customerId, query: { pageSize: 2 } });
  const second = await list({ id: customerId, query: { page: 2, pageSize: 2 } });

  expect(first.items.map(({ id }) => id)).toEqual([toEventId(13), toEventId(12)]);
  expect(second.items.map(({ id }) => id)).toEqual([toEventId(11), toEventId(19)]);
});

test("events of another customer are left out of the rows and the total", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001702";
  const otherId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001703";
  await insertCustomer({ db: seeded.db, id: customerId });
  await insertCustomer({ db: seeded.db, id: otherId });
  await addEvent({ id: toEventId(21), customerId });
  await addEvent({ id: toEventId(22), customerId: otherId });

  const page = await list({ id: customerId });

  expect(page).toMatchObject({ total: 1, page: 1, pageSize: 25 });
  expect(page.items.map(({ id }) => id)).toEqual([toEventId(21)]);
});

test("an event without a rider has no rider name", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001704";
  await insertCustomer({ db: seeded.db, id: customerId });
  await addEvent({ id: toEventId(31), customerId, rider: null });

  const page = await list({ id: customerId });

  expect(page.items).toEqual([
    {
      id: toEventId(31),
      customerId,
      event: "released",
      riderId: null,
      riderName: null,
      byId: ownerId,
      byName: "Demo Owner",
      createdAt: "2026-06-10T02:00:00.000Z",
    },
  ]);
});

test("the default page holds 25 events, the total counts all, and byName is who acted", async () => {
  const customerId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001705";
  const cashierId = await readEmployeeId({ db: seeded.db, username: "cashier" });
  await insertCustomer({ db: seeded.db, id: customerId });

  for (let n = 40; n < 66; n += 1) {
    await addEvent({ id: toEventId(n), customerId });
  }

  await addEvent({ id: toEventId(66), customerId, createdAt: "2026-06-11T02:00:00Z", by: cashierId });

  const first = await list({ id: customerId });
  const past = await list({ id: customerId, query: { page: 3 } });

  expect(first).toMatchObject({ total: 27, page: 1, pageSize: 25 });
  expect(first.items).toHaveLength(25);
  expect(first.items[0]).toMatchObject({ riderName: "Mario Cruz", byName: "Ligaya Santos" });
  expect(past).toMatchObject({ items: [], total: 27 });
});

test("a bad id is reported before a bad page, a bad page before an unknown customer", async () => {
  const unknownId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001799";
  const send = (id: string) => runRpc({ db: seeded.db, fn: "list_customer_ownerships", rawArgs: { id, query: { page: 0 } }, actorId: ownerId });

  await expect(send("nope")).rejects.toMatchObject({ statusCode: 400, body: { message: "The request is invalid." } });
  await expect(send(unknownId)).rejects.toMatchObject({ statusCode: 400, body: { details: { field: "page" } } });
  await expect(list({ id: unknownId })).rejects.toMatchObject({ statusCode: 404, body: { message: "Customer not found." } });
});
