import type { TAgingBucket } from "@wrs/contract/customer";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCreditAging } from "../../../../domain/customer/getCreditAging.ts";
import { AGING_EDGES, FIRST_INSTANT_OF_TODAY_IN_MANILA } from "../../support/agingEdges.ts";
import { clearReceivables } from "../../support/clearReceivables.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertNamedCustomer } from "../../support/insertNamedCustomer.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const DEFAULT_LIMIT = 41113;
const MAX_AMOUNT = 2147483647;

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const toTestId = (suffix: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;

const read = () => runHandler({ db: seeded.db, actorId: ownerId, now: FIRST_INSTANT_OF_TODAY_IN_MANILA, run: (ctx) => getCreditAging(ctx) });

const addCustomer = async ({ suffix, firstName = "Ana", lastName = "Cruz" }: { suffix: number; firstName?: string; lastName?: string }) => {
  const id = toTestId(suffix);
  await insertNamedCustomer({ db: seeded.db, id, firstName, lastName });

  return id;
};

type TCustomerOptions = { suffix: number; creditBalance: number; agingBucket: TAgingBucket; lastDeliveredAt?: string };

const toCustomer = ({ suffix, creditBalance, agingBucket, lastDeliveredAt }: TCustomerOptions) => ({
  id: toTestId(suffix),
  firstName: "Ana",
  lastName: "Cruz",
  phone: `5f000000${suffix}`,
  address: "Purok 1",
  status: "active",
  riderId: null,
  riderName: null,
  deliveryIntervalDays: null,
  creditEnabled: false,
  creditLimitOverride: null,
  creditLimit: DEFAULT_LIMIT,
  depositWaived: false,
  heldByType: { round: 0, slim: 0 },
  containersHeld: 0,
  depositOnFile: 0,
  creditBalance,
  agingBucket,
  lastDeliveredAt: lastDeliveredAt ?? null,
  nextDueOn: null,
  dueStatus: "due",
  coverage: null,
  createdAt: "2026-01-02T03:04:05.006Z",
  updatedAt: "2026-01-03T04:05:06.007Z",
});

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertSetting({ db, key: "customer.creditLimit", value: DEFAULT_LIMIT, effectiveFrom: "2026-06-14T16:00:00.000Z" });
  await sql`alter table customers alter column first_name type varchar(255) collate "C"`.execute(db);
  await sql`alter table customers alter column last_name type varchar(255) collate "C"`.execute(db);
});

beforeEach(async () => {
  await clearReceivables(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("answers the four buckets when nobody owes", async () => {
  const aging = await read();

  expect(aging).toEqual({
    buckets: [
      { bucket: "current", total: 0, customers: [] },
      { bucket: "7", total: 0, customers: [] },
      { bucket: "15", total: 0, customers: [] },
      { bucket: "30+", total: 0, customers: [] },
    ],
    grandTotal: 0,
  });
});

test("puts a customer in the bucket of the age of his oldest unpaid day, oldest day first", async () => {
  const { db } = seeded;

  for (const { days, createdAt, amount } of AGING_EDGES) {
    const customerId = await addCustomer({ suffix: 8000 + days });
    await insertDelivery({ db, customerId, amount, createdAt });
  }

  const aging = await read();

  const [day0, day6, day7, day14, day15, day29, day30] = AGING_EDGES.map(({ days, createdAt, bucket, amount }) =>
    toCustomer({ suffix: 8000 + days, creditBalance: amount, agingBucket: bucket, lastDeliveredAt: createdAt })
  );

  expect(aging).toEqual({
    buckets: [
      { bucket: "current", total: 204, customers: [day6, day0] },
      { bucket: "7", total: 216, customers: [day14, day7] },
      { bucket: "15", total: 240, customers: [day29, day15] },
      { bucket: "30+", total: 131, customers: [day30] },
    ],
    grandTotal: 791,
  });
});

test("counts the whole balance by the oldest charge that is still unpaid, and only for a customer who owes", async () => {
  const { db } = seeded;
  const old = "2026-04-01T02:00:00.000Z";
  const mixedId = await addCustomer({ suffix: 8101 });
  const paidOldId = await addCustomer({ suffix: 8102 });
  const loweredId = await addCustomer({ suffix: 8103 });
  const settledId = await addCustomer({ suffix: 8104 });
  const overpaidId = await addCustomer({ suffix: 8105 });
  const ignoredId = await addCustomer({ suffix: 8106 });
  await insertDelivery({ db, customerId: mixedId, amount: 601, createdAt: old });
  await insertDelivery({ db, customerId: mixedId, amount: 41, createdAt: "2026-06-13T02:00:00.000Z" });
  await insertDelivery({ db, customerId: paidOldId, amount: 503, createdAt: old });
  await insertPayment({ db, customerId: paidOldId, amount: 503, createdAt: old });
  await insertWalkInSale({ db, customerId: paidOldId, amount: 43, createdAt: "2026-06-12T02:00:00.000Z" });
  await insertDelivery({ db, customerId: loweredId, amount: 307, createdAt: old });
  await insertCreditAdjustment({ db, customerId: loweredId, amount: -307, createdAt: old });
  await insertCreditAdjustment({ db, customerId: loweredId, amount: 47, createdAt: "2026-06-05T02:00:00.000Z" });
  await insertDelivery({ db, customerId: settledId, amount: 211, createdAt: old });
  await insertPayment({ db, customerId: settledId, amount: 211, createdAt: old });
  await insertPayment({ db, customerId: overpaidId, amount: 97, createdAt: old });
  await insertDelivery({ db, customerId: ignoredId, amount: 53, createdAt: old, voidedAt: old });
  await insertDelivery({ db, customerId: ignoredId, amount: 59, createdAt: old, paymentType: "cash" });

  const aging = await read();

  expect(aging).toEqual({
    buckets: [
      { bucket: "current", total: 43, customers: [toCustomer({ suffix: 8102, creditBalance: 43, agingBucket: "current", lastDeliveredAt: old })] },
      { bucket: "7", total: 47, customers: [toCustomer({ suffix: 8103, creditBalance: 47, agingBucket: "7", lastDeliveredAt: old })] },
      { bucket: "15", total: 0, customers: [] },
      {
        bucket: "30+",
        total: 642,
        customers: [toCustomer({ suffix: 8101, creditBalance: 642, agingBucket: "30+", lastDeliveredAt: "2026-06-13T02:00:00.000Z" })],
      },
    ],
    grandTotal: 732,
  });
});

test("orders a bucket by oldest unpaid Manila day, last name, first name and id", async () => {
  const { db } = seeded;

  const customers = [
    { suffix: 8209, firstName: "Abel", lastName: "Zamora", createdAt: "2026-06-11T16:10:00.000Z" },
    { suffix: 8208, firstName: "Abe", lastName: "Élan", createdAt: "2026-06-11T16:20:00.000Z" },
    { suffix: 8207, firstName: "Fe", lastName: "Cruz", createdAt: "2026-06-11T16:30:00.000Z" },
    { suffix: 8206, firstName: "Fe", lastName: "Cruz", createdAt: "2026-06-11T16:40:00.000Z" },
    { suffix: 8205, firstName: "Émil", lastName: "Cruz", createdAt: "2026-06-11T16:50:00.000Z" },
    { suffix: 8204, firstName: "Ben", lastName: "Cruz", createdAt: "2026-06-11T17:00:00.000Z" },
    { suffix: 8203, firstName: "ana", lastName: "Cruz", createdAt: "2026-06-11T17:10:00.000Z" },
    { suffix: 8202, firstName: "Yan", lastName: "Beta", createdAt: "2026-06-11T17:20:00.000Z" },
    { suffix: 8201, firstName: "Zoe", lastName: "alpha", createdAt: "2026-06-11T17:30:00.000Z" },
    { suffix: 8211, firstName: "Abe", lastName: "Cruz", createdAt: "2026-06-11T17:40:00.000Z" },
    { suffix: 8210, firstName: "Zed", lastName: "Zulu", createdAt: "2026-06-11T15:00:00.000Z" },
  ];

  for (const [index, { suffix, firstName, lastName, createdAt }] of customers.entries()) {
    const customerId = await addCustomer({ suffix, firstName, lastName });
    await insertDelivery({ db, customerId, amount: 100 + index, createdAt });
  }

  const aging = await read();

  expect(aging.buckets.map((bucket) => bucket.customers.map(({ id }) => id))).toEqual([
    [8210, 8201, 8202, 8211, 8203, 8204, 8205, 8206, 8207, 8208, 8209].map(toTestId),
    [],
    [],
    [],
  ]);
});

test("adds up balances, bucket totals and the grand total above 2147483647", async () => {
  const { db } = seeded;
  const recent = "2026-06-13T02:00:00.000Z";
  const old = "2026-04-01T02:00:00.000Z";

  const rows = [
    { suffix: 8301, createdAt: recent },
    { suffix: 8302, createdAt: recent },
    { suffix: 8303, createdAt: old },
  ];

  for (const { suffix, createdAt } of rows) {
    const customerId = await addCustomer({ suffix });
    await insertDelivery({ db, customerId, amount: MAX_AMOUNT, createdAt });
    await insertDelivery({ db, customerId, amount: MAX_AMOUNT, createdAt });
  }

  const aging = await read();

  const owed = { creditBalance: 4294967294 };

  expect(aging).toEqual({
    buckets: [
      {
        bucket: "current",
        total: 8589934588,
        customers: [8301, 8302].map((suffix) => toCustomer({ suffix, ...owed, agingBucket: "current", lastDeliveredAt: recent })),
      },
      { bucket: "7", total: 0, customers: [] },
      { bucket: "15", total: 0, customers: [] },
      { bucket: "30+", total: 4294967294, customers: [toCustomer({ suffix: 8303, ...owed, agingBucket: "30+", lastDeliveredAt: old })] },
    ],
    grandTotal: 12884901882,
  });
});
