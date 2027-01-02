import { randomUUID } from "node:crypto";
import type { TPage } from "@wrs/contract/common";
import type { TDepositEntry, TDepositListQuery } from "@wrs/contract/deposit";
import type { Insertable } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { TDatabase } from "../../../../db/createDb.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { logInCookies } from "../../support/logInCookies.ts";
import { openSeededApp } from "../../support/openSeededApp.ts";
import { postRpc } from "../../support/postRpc.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CUSTOMER_ID = randomUUID();
const OTHER_CUSTOMER_ID = randomUUID();
const SESSION_ID = randomUUID();
const TRIP_ID = randomUUID();
const REF_ID = randomUUID();
const AT = "2026-06-05T00:00:00.000Z";

let seeded: Awaited<ReturnType<typeof openSeededApp>>;
let cookies: Record<string, string>;
let cashierId: string;

const toId = (n: number) => `00000000-0000-4000-b130-${String(n).padStart(12, "0")}`;

const insertDeposit = async (n: number, changes: Partial<Insertable<TDatabase["deposit_entries"]>> = {}) => {
  await seeded.db
    .insertInto("deposit_entries")
    .values({
      id: toId(n),
      customer_id: CUSTOMER_ID,
      container_type: "slim",
      qty: 1,
      amount: 100,
      kind: "collected",
      created_by: cashierId,
      created_at: AT,
      updated_at: AT,
      ...changes,
    })
    .execute();
};

const list = async (query: TDepositListQuery = {}) => {
  const response = await postRpc({ app: seeded.app, cookies, fn: "list_deposits", payload: { query } });

  return response.json<TPage<TDepositEntry>>();
};

const listIds = async (query?: TDepositListQuery) => {
  const { items } = await list(query);

  return items.map(({ id }) => id);
};

beforeAll(async () => {
  seeded = await openSeededApp();
  const { app, db } = seeded;
  cookies = await logInCookies({ app, username: "owner" });
  cashierId = await readEmployeeId({ db, username: "cashier" });
  const riderId = await readEmployeeId({ db, username: "rider1" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  await insertCustomer({ db, id: OTHER_CUSTOMER_ID });
  await insertDrawerSession({ db, id: SESSION_ID, cashierId, closedAt: AT });
  await db.insertInto("trips").values({ id: TRIP_ID, rider_id: riderId, created_by: riderId, loaded_at: AT, created_at: AT }).execute();
  await db.insertInto("container_types").values({ code: "jug", deliverable: false, deposit_amount: 100 }).execute();
});

beforeEach(async () => {
  await seeded.db.deleteFrom("deposit_entries").execute();
});

afterAll(async () => {
  await seeded.close();
});

test("shows every field, with null for what a deposit does not have and any container code", async () => {
  await insertDeposit(1, {
    qty: 2,
    amount: 30_000,
    kind: "refunded",
    method: "cash",
    drawer_session_id: SESSION_ID,
    ref_type: "container_return",
    ref_id: REF_ID,
    updated_at: "2026-06-06T01:02:03.004Z",
  });

  await insertDeposit(2, { container_type: "jug", amount: 0, kind: "waived" });
  await insertDeposit(3, { container_type: "round", method: "e_wallet", trip_id: TRIP_ID });
  await insertDeposit(4, { kind: "forfeited" });

  const { first_name: firstName, last_name: lastName } = await seeded.db
    .selectFrom("employees")
    .select(["first_name", "last_name"])
    .where("id", "=", cashierId)
    .executeTakeFirstOrThrow();

  const page = await list();

  const plain = {
    customerId: CUSTOMER_ID,
    customerName: "Ana Cruz",
    containerType: "slim",
    qty: 1,
    amount: 100,
    method: null,
    tripId: null,
    drawerSessionId: null,
    refType: null,
    refId: null,
    createdBy: cashierId,
    byName: `${firstName} ${lastName}`,
    createdAt: AT,
    updatedAt: AT,
  };

  expect(page).toEqual({
    items: [
      { ...plain, id: toId(4), kind: "forfeited" },
      { ...plain, id: toId(3), containerType: "round", kind: "collected", method: "e_wallet", tripId: TRIP_ID },
      { ...plain, id: toId(2), containerType: "jug", kind: "waived", amount: 0 },
      {
        ...plain,
        id: toId(1),
        qty: 2,
        amount: 30_000,
        kind: "refunded",
        method: "cash",
        drawerSessionId: SESSION_ID,
        refType: "container_return",
        refId: REF_ID,
        updatedAt: "2026-06-06T01:02:03.004Z",
      },
    ],
    total: 4,
    page: 1,
    pageSize: 25,
  });
});

test("keeps the deposits of one customer", async () => {
  await insertDeposit(1);
  await insertDeposit(2, { customer_id: OTHER_CUSTOMER_ID });
  await insertDeposit(3);

  const one = await list({ customerId: CUSTOMER_ID });
  const unknown = await list({ customerId: randomUUID() });

  expect(one).toMatchObject({ items: [{ id: toId(3) }, { id: toId(1) }], total: 2 });
  expect(unknown).toMatchObject({ items: [], total: 0 });
});

test("deposits of one instant are ordered by id, highest first, also across pages", async () => {
  for (const n of [2, 4, 1, 3]) {
    await insertDeposit(n);
  }

  const first = await listIds({ pageSize: 3 });
  const second = await list({ page: 2, pageSize: 3 });

  expect(first).toEqual([4, 3, 2].map(toId));
  expect(second).toMatchObject({ items: [{ id: toId(1) }], total: 4, page: 2, pageSize: 3 });
});

test("a later deposit comes before one with a higher id", async () => {
  await insertDeposit(1, { created_at: "2026-06-06T00:00:00.000Z" });
  await insertDeposit(2);

  const ids = await listIds();

  expect(ids).toEqual([1, 2].map(toId));
});
