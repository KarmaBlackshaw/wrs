import { randomUUID } from "node:crypto";
import type { TDepositKind } from "@wrs/contract/deposit";
import { afterAll, beforeAll, expect, test } from "vitest";
import { customerBalances } from "../../../../domain/customer/customerBalances.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

const CUSTOMER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001301";
const NEIGHBOUR_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001302";
const EMPTY_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000001303";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const insertDeposit = async ({ customerId, kind, amount }: { customerId: string; kind: TDepositKind; amount: number }) => {
  await seeded.db
    .insertInto("deposit_entries")
    .values({
      id: randomUUID(),
      customer_id: customerId,
      container_type: "round",
      qty: 1,
      amount,
      kind,
      created_by: ownerId,
      created_at: "2026-06-01T02:00:00Z",
    })
    .execute();
};

const readBalances = async (customerId: string) => {
  const balances = await seeded.db.selectFrom(customerBalances().as("b")).selectAll().where("b.customerId", "=", customerId).executeTakeFirstOrThrow();

  return balances;
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;

  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertCustomer({ db, id: CUSTOMER_ID });
  await insertCustomer({ db, id: NEIGHBOUR_ID });
  await insertCustomer({ db, id: EMPTY_ID });
  await db.updateTable("customers").set({ delivery_interval_days: 10 }).where("id", "=", CUSTOMER_ID).execute();

  await db
    .insertInto("container_types")
    .values([
      { code: "keg", deliverable: false, deposit_amount: 0 },
      { code: "jug", deliverable: false, deposit_amount: 0 },
    ])
    .execute();

  const customerId = CUSTOMER_ID;
  const voidedAt = "2026-06-12T02:00:00Z";

  await insertDelivery({ db, customerId, amount: 1000, createdAt: "2026-06-01T02:00:00Z" });
  await insertDelivery({ db, customerId, amount: 2000, createdAt: "2026-06-03T02:00:00Z" });
  await insertDelivery({ db, customerId, amount: 4000, createdAt: "2026-06-05T02:00:00Z", paymentType: "cash" });
  await insertDelivery({ db, customerId, amount: 8000, createdAt: "2026-06-09T02:00:00Z", voidedAt });

  const createdAt = "2026-06-04T02:00:00Z";

  await insertWalkInSale({ db, customerId, amount: 100, createdAt });
  await insertWalkInSale({ db, customerId, amount: 200, createdAt });
  await insertWalkInSale({ db, customerId, amount: 400, createdAt, paymentType: "cash" });
  await insertWalkInSale({ db, customerId, amount: 800, createdAt, voidedAt });
  await insertWalkInSale({ db, amount: 1600, createdAt });

  await insertCreditAdjustment({ db, customerId, amount: 50, createdAt });
  await insertCreditAdjustment({ db, customerId, amount: -20, createdAt });

  await insertPayment({ db, customerId, amount: 500, createdAt });
  await insertPayment({ db, customerId, amount: 700, createdAt });
  await insertPayment({ db, customerId, amount: 900, createdAt, voidedAt });

  await insertDeposit({ customerId, kind: "collected", amount: 10_000 });
  await insertDeposit({ customerId, kind: "collected", amount: 3000 });
  await insertDeposit({ customerId, kind: "refunded", amount: 2000 });
  await insertDeposit({ customerId, kind: "forfeited", amount: 500 });
  await insertDeposit({ customerId, kind: "waived", amount: 9000 });

  const movement = { db, createdBy: ownerId, customerId, isFull: true } as const;
  const toCustomer = { ...movement, type: "to_customer", from: "station", to: "customer" } as const;
  const fromCustomer = { ...movement, type: "returned", from: "customer", to: "station" } as const;
  const elsewhere = { ...movement, type: "to_rider", from: "station", to: "rider" } as const;

  await insertMovementRow({ ...toCustomer, containerType: "round", qty: 5 });
  await insertMovementRow({ ...toCustomer, containerType: "round", qty: 2 });
  await insertMovementRow({ ...fromCustomer, containerType: "round", qty: 3 });
  await insertMovementRow({ ...movement, type: "to_customer", from: "customer", to: "customer", containerType: "round", qty: 10 });
  await insertMovementRow({ ...toCustomer, containerType: "slim", qty: 6 });
  await insertMovementRow({ ...toCustomer, containerType: "slim", qty: 1 });
  await insertMovementRow({ ...fromCustomer, containerType: "slim", qty: 7 });
  await insertMovementRow({ ...elsewhere, containerType: "keg", qty: 9 });
  await insertMovementRow({ ...toCustomer, containerType: "jug", qty: 2 });

  await insertDelivery({ db, customerId: NEIGHBOUR_ID, amount: 77, createdAt: "2026-06-07T02:00:00Z" });
  await insertPayment({ db, customerId: NEIGHBOUR_ID, amount: 11, createdAt });
  await insertDeposit({ customerId: NEIGHBOUR_ID, kind: "collected", amount: 13 });
  await insertMovementRow({ ...toCustomer, customerId: NEIGHBOUR_ID, containerType: "round", qty: 4 });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("adds up only the rows that count", async () => {
  const balances = await readBalances(CUSTOMER_ID);

  expect(balances).toEqual({
    customerId: CUSTOMER_ID,
    creditBalance: 2130,
    depositOnFile: 10_500,
    heldByType: { round: 14, slim: 0, keg: 0, jug: 2 },
    containersHeld: 16,
    lastDeliveredAt: new Date("2026-06-05T02:00:00Z"),
    nextDueOn: "2026-06-15",
    oldestUnpaidOn: "2026-06-03",
  });
});

test("keeps the rows of another customer apart", async () => {
  const balances = await readBalances(NEIGHBOUR_ID);

  expect(balances).toEqual({
    customerId: NEIGHBOUR_ID,
    creditBalance: 66,
    depositOnFile: 13,
    heldByType: { round: 4 },
    containersHeld: 4,
    lastDeliveredAt: new Date("2026-06-07T02:00:00Z"),
    nextDueOn: null,
    oldestUnpaidOn: "2026-06-07",
  });
});

test("answers zeros for a customer with no rows", async () => {
  const balances = await readBalances(EMPTY_ID);

  expect(balances).toEqual({
    customerId: EMPTY_ID,
    creditBalance: 0,
    depositOnFile: 0,
    heldByType: {},
    containersHeld: 0,
    lastDeliveredAt: null,
    nextDueOn: null,
    oldestUnpaidOn: null,
  });
});
