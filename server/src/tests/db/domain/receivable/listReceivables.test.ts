import type { TAgingBucket } from "@wrs/contract/customer";
import type { TReceivableBuckets, TReceivableListQuery } from "@wrs/contract/receivable";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { listReceivables } from "../../../../domain/receivable/listReceivables.ts";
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
const NO_BUCKETS = { current: 0, "7": 0, "15": 0, "30+": 0 };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const toTestId = (suffix: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;

const list = (query: TReceivableListQuery = {}) =>
  runHandler({ db: seeded.db, actorId: ownerId, now: FIRST_INSTANT_OF_TODAY_IN_MANILA, run: (ctx) => listReceivables(ctx, { query }) });

const addCustomer = async ({ suffix, firstName = "Ana", lastName = "Cruz" }: { suffix: number; firstName?: string; lastName?: string }) => {
  const id = toTestId(suffix);
  await insertNamedCustomer({ db: seeded.db, id, firstName, lastName });

  return id;
};

type TItemOptions = {
  suffix: number;
  name?: string;
  phone?: string;
  creditBalance: number;
  creditLimit?: number;
  agingBucket: TAgingBucket;
  oldestUnpaidOn: string;
  lastPaymentAt?: string;
  buckets: Partial<TReceivableBuckets>;
};

const toItem = (options: TItemOptions) => {
  const { suffix, name = "Ana Cruz", phone = `5f000000${suffix}`, creditLimit = DEFAULT_LIMIT, lastPaymentAt = null } = options;
  const { creditBalance, agingBucket, oldestUnpaidOn, buckets } = options;

  return {
    customerId: toTestId(suffix),
    name,
    phone,
    creditBalance,
    creditLimit,
    agingBucket,
    oldestUnpaidOn,
    lastPaymentAt,
    buckets: { ...NO_BUCKETS, ...buckets },
  };
};

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertSetting({ db, key: "customer.creditLimit", value: DEFAULT_LIMIT, effectiveFrom: "2026-06-14T16:00:00.000Z" });
  await insertSetting({ db, key: "customer.creditLimit", value: 99991, effectiveFrom: "2026-06-14T16:00:00.001Z" });
});

beforeEach(async () => {
  await clearReceivables(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each(AGING_EDGES)("a charge $days days old is in bucket $bucket", async ({ days, createdAt, manilaDay, bucket, amount }) => {
  const { db } = seeded;
  const suffix = 1100 + days;
  const customerId = await addCustomer({ suffix });
  await insertDelivery({ db, customerId, amount, createdAt });

  const page = await list();

  const buckets = { [bucket]: amount };

  expect(page).toEqual({
    items: [toItem({ suffix, creditBalance: amount, agingBucket: bucket, oldestUnpaidOn: manilaDay, buckets })],
    total: 1,
    page: 1,
    pageSize: 25,
    totals: { balance: amount, customers: 1, buckets: { ...NO_BUCKETS, ...buckets } },
  });
});

test("puts each charge of one customer in the bucket of its own age", async () => {
  const { db } = seeded;
  const customerId = await addCustomer({ suffix: 1201 });

  for (const { createdAt, amount } of AGING_EDGES) {
    await insertDelivery({ db, customerId, amount, createdAt });
  }

  const page = await list();

  const buckets = { current: 204, "7": 216, "15": 240, "30+": 131 };

  expect(page).toEqual({
    items: [toItem({ suffix: 1201, creditBalance: 791, agingBucket: "30+", oldestUnpaidOn: "2026-05-16", buckets })],
    total: 1,
    page: 1,
    pageSize: 25,
    totals: { balance: 791, customers: 1, buckets },
  });
});

test("payments and lowering adjustments together settle the oldest charge first, and only the rest of a charge is counted", async () => {
  const { db } = seeded;
  const customerId = await addCustomer({ suffix: 1301 });
  const olderPaymentId = toTestId(1302);
  await insertDelivery({ db, customerId, amount: 1021, createdAt: "2026-06-13T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, amount: 1019, createdAt: "2026-06-05T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId, amount: 1013, createdAt: "2026-05-25T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount: 1009, createdAt: "2026-05-05T02:00:00.000Z" });
  await insertPayment({ db, customerId, id: olderPaymentId, amount: 500, createdAt: "2026-06-12T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 3, createdAt: "2026-06-13T05:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, amount: -601, createdAt: "2026-06-14T05:00:00.000Z" });
  await db.updateTable("payments").set({ updated_at: "2026-06-14T00:00:00.000Z" }).where("id", "=", olderPaymentId).execute();

  const page = await list();

  const buckets = { current: 1021, "7": 1019, "15": 918, "30+": 0 };

  expect(page).toEqual({
    items: [
      toItem({
        suffix: 1301,
        creditBalance: 2958,
        agingBucket: "15",
        oldestUnpaidOn: "2026-05-25",
        lastPaymentAt: "2026-06-13T05:00:00.000Z",
        buckets,
      }),
    ],
    total: 1,
    page: 1,
    pageSize: 25,
    totals: { balance: 2958, customers: 1, buckets },
  });
});

test("ignores voided and cash rows, rows without a customer and the rows of another customer", async () => {
  const { db } = seeded;
  const customerId = await addCustomer({ suffix: 2001, firstName: "Ligaya", lastName: "Reyes" });
  const otherId = await addCustomer({ suffix: 2002, firstName: "Nilo", lastName: "Santos" });
  const voidedAt = "2026-06-14T01:00:00.000Z";
  await insertDelivery({ db, customerId, amount: 211, createdAt: "2026-06-10T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount: 1000003, createdAt: "2026-04-01T02:00:00.000Z", voidedAt });
  await insertDelivery({ db, customerId, amount: 1000033, createdAt: "2026-04-02T02:00:00.000Z", paymentType: "cash" });
  await insertWalkInSale({ db, customerId, amount: 1000037, createdAt: "2026-04-03T02:00:00.000Z", voidedAt });
  await insertWalkInSale({ db, customerId, amount: 1000039, createdAt: "2026-04-04T02:00:00.000Z", paymentType: "cash" });
  await insertWalkInSale({ db, amount: 1000081, createdAt: "2026-04-05T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 11, method: "e_wallet", createdAt: "2026-06-11T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 17, createdAt: "2026-06-13T02:00:00.000Z", voidedAt });
  await insertDelivery({ db, customerId: otherId, amount: 307, createdAt: "2026-05-01T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId: otherId, amount: 401, createdAt: "2026-06-01T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId: otherId, amount: 53, createdAt: "2026-06-12T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId: otherId, amount: -23, createdAt: "2026-06-12T03:00:00.000Z" });
  await insertPayment({ db, customerId: otherId, amount: 29, createdAt: "2026-06-13T03:00:00.000Z" });

  const page = await list();

  expect(page).toEqual({
    items: [
      toItem({
        suffix: 2002,
        name: "Nilo Santos",
        creditBalance: 709,
        agingBucket: "30+",
        oldestUnpaidOn: "2026-05-01",
        lastPaymentAt: "2026-06-13T03:00:00.000Z",
        buckets: { current: 53, "7": 401, "30+": 255 },
      }),
      toItem({
        suffix: 2001,
        name: "Ligaya Reyes",
        creditBalance: 200,
        agingBucket: "current",
        oldestUnpaidOn: "2026-06-10",
        lastPaymentAt: "2026-06-11T02:00:00.000Z",
        buckets: { current: 200 },
      }),
    ],
    total: 2,
    page: 1,
    pageSize: 25,
    totals: { balance: 909, customers: 2, buckets: { current: 253, "7": 401, "15": 0, "30+": 255 } },
  });
});

test("counts the rows dated after now", async () => {
  const { db } = seeded;
  const customerId = await addCustomer({ suffix: 2101 });
  await insertDelivery({ db, customerId, amount: 61, createdAt: "2026-06-20T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 7, createdAt: "2026-06-21T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, amount: 5, createdAt: "2026-06-22T02:00:00.000Z" });

  const page = await list();

  expect(page.items).toEqual([
    toItem({
      suffix: 2101,
      creditBalance: 59,
      agingBucket: "current",
      oldestUnpaidOn: "2026-06-20",
      lastPaymentAt: "2026-06-21T02:00:00.000Z",
      buckets: { current: 59 },
    }),
  ]);
});

test("leaves out a customer who owes 0 or less, from the items and from the totals", async () => {
  const { db } = seeded;
  const createdAt = "2026-06-10T02:00:00.000Z";
  const paidId = await addCustomer({ suffix: 2201 });
  const overpaidId = await addCustomer({ suffix: 2202 });
  const loweredId = await addCustomer({ suffix: 2203 });
  const owingId = await addCustomer({ suffix: 2204 });
  await insertDelivery({ db, customerId: paidId, amount: 503, createdAt });
  await insertPayment({ db, customerId: paidId, amount: 503, createdAt });
  await insertPayment({ db, customerId: overpaidId, amount: 97, createdAt });
  await insertDelivery({ db, customerId: loweredId, amount: 71, createdAt });
  await insertCreditAdjustment({ db, customerId: loweredId, amount: -71, createdAt });
  await insertDelivery({ db, customerId: owingId, amount: 13, createdAt });

  const page = await list();

  expect(page).toEqual({
    items: [toItem({ suffix: 2204, creditBalance: 13, agingBucket: "current", oldestUnpaidOn: "2026-06-10", buckets: { current: 13 } })],
    total: 1,
    page: 1,
    pageSize: 25,
    totals: { balance: 13, customers: 1, buckets: { ...NO_BUCKETS, current: 13 } },
  });
});

test("puts the highest balance first and breaks a tie by id, and shows a pending customer and the own credit limit", async () => {
  const { db } = seeded;
  const lastId = await addCustomer({ suffix: 3103, firstName: "Abel", lastName: "Abad" });
  const firstId = toTestId(3102);
  await insertNamedCustomer({ db, id: firstId, firstName: "Bea", lastName: "Abad", creditLimit: 70001 });
  const middleId = toTestId(3101);
  await insertNamedCustomer({ db, id: middleId, firstName: "Zeny", lastName: "Zamora", status: "pending" });
  await insertDelivery({ db, customerId: lastId, amount: 500, createdAt: "2026-05-01T02:00:00.000Z" });
  await insertDelivery({ db, customerId: firstId, amount: 900, createdAt: "2026-06-13T02:00:00.000Z" });
  await insertDelivery({ db, customerId: middleId, amount: 500, createdAt: "2026-06-12T02:00:00.000Z" });

  const page = await list();

  expect(page.items).toEqual([
    toItem({
      suffix: 3102,
      name: "Bea Abad",
      creditBalance: 900,
      creditLimit: 70001,
      agingBucket: "current",
      oldestUnpaidOn: "2026-06-13",
      buckets: { current: 900 },
    }),
    toItem({ suffix: 3101, name: "Zeny Zamora", creditBalance: 500, agingBucket: "current", oldestUnpaidOn: "2026-06-12", buckets: { current: 500 } }),
    toItem({ suffix: 3103, name: "Abel Abad", creditBalance: 500, agingBucket: "30+", oldestUnpaidOn: "2026-05-01", buckets: { "30+": 500 } }),
  ]);
});

describe("filter, search and pages", () => {
  const ITEMS = {
    jose: toItem({
      suffix: 4001,
      name: "José Peña",
      phone: "09171230001",
      creditBalance: 642,
      agingBucket: "30+",
      oldestUnpaidOn: "2026-04-01",
      buckets: { current: 41, "30+": 601 },
    }),
    maria: toItem({
      suffix: 4002,
      name: "Maria Santos",
      phone: "09998887777",
      creditBalance: 313,
      agingBucket: "current",
      oldestUnpaidOn: "2026-06-12",
      buckets: { current: 313 },
    }),
    pedro: toItem({
      suffix: 4003,
      name: "Pedro Reyes",
      phone: "09175550003",
      creditBalance: 211,
      agingBucket: "7",
      oldestUnpaidOn: "2026-06-05",
      buckets: { "7": 211 },
    }),
    luz: toItem({
      suffix: 4004,
      name: "Luz Garcia",
      phone: "09175550004",
      creditBalance: 109,
      agingBucket: "15",
      oldestUnpaidOn: "2026-05-25",
      buckets: { "15": 109 },
    }),
  };

  const TOTALS = { balance: 1275, customers: 4, buckets: { current: 354, "7": 211, "15": 109, "30+": 601 } };

  const CASES: { query: TReceivableListQuery; shown: (keyof typeof ITEMS)[]; total: number }[] = [
    { query: {}, shown: ["jose", "maria", "pedro", "luz"], total: 4 },
    { query: { aging: "current" }, shown: ["maria"], total: 1 },
    { query: { aging: "7" }, shown: ["pedro"], total: 1 },
    { query: { aging: "15" }, shown: ["luz"], total: 1 },
    { query: { aging: "30+" }, shown: ["jose"], total: 1 },
    { query: { q: "jose pen" }, shown: ["jose"], total: 1 },
    { query: { q: "SANTOS" }, shown: ["maria"], total: 1 },
    { query: { q: "ria San" }, shown: ["maria"], total: 1 },
    { query: { q: "9998887" }, shown: ["maria"], total: 1 },
    { query: { q: "555000" }, shown: ["pedro", "luz"], total: 2 },
    { query: { q: "" }, shown: ["jose", "maria", "pedro", "luz"], total: 4 },
    { query: { q: "Purok" }, shown: [], total: 0 },
    { query: { q: "%" }, shown: [], total: 0 },
    { query: { aging: "7", q: "Reyes" }, shown: ["pedro"], total: 1 },
    { query: { aging: "7", q: "Santos" }, shown: [], total: 0 },
    { query: { pageSize: 1, page: 2 }, shown: ["maria"], total: 4 },
    { query: { pageSize: 3, page: 2 }, shown: ["luz"], total: 4 },
    { query: { pageSize: 1, page: 2, q: "555000" }, shown: ["luz"], total: 2 },
    { query: { page: 9 }, shown: [], total: 4 },
  ];

  beforeAll(async () => {
    const { db } = seeded;

    for (const { customerId, name, phone } of Object.values(ITEMS)) {
      const [firstName = "", lastName = ""] = name.split(" ");
      await insertNamedCustomer({ db, id: customerId, firstName, lastName, phone });
    }
  });

  beforeEach(async () => {
    const { db } = seeded;
    await insertDelivery({ db, customerId: ITEMS.jose.customerId, amount: 601, createdAt: "2026-04-01T02:00:00.000Z" });
    await insertDelivery({ db, customerId: ITEMS.jose.customerId, amount: 41, createdAt: "2026-06-14T02:00:00.000Z" });
    await insertDelivery({ db, customerId: ITEMS.maria.customerId, amount: 313, createdAt: "2026-06-12T02:00:00.000Z" });
    await insertDelivery({ db, customerId: ITEMS.pedro.customerId, amount: 211, createdAt: "2026-06-05T02:00:00.000Z" });
    await insertDelivery({ db, customerId: ITEMS.luz.customerId, amount: 109, createdAt: "2026-05-25T02:00:00.000Z" });
  });

  test.each(CASES)("$query shows $shown, with the totals of everyone who owes", async ({ query, shown, total }) => {
    const page = await list(query);

    expect(page).toEqual({
      items: shown.map((key) => ITEMS[key]),
      total,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 25,
      totals: TOTALS,
    });
  });
});

test("adds up balances, buckets and totals above 2147483647", async () => {
  const { db } = seeded;
  const secondId = await addCustomer({ suffix: 5002 });
  const firstId = await addCustomer({ suffix: 5001 });
  const times = ["2026-04-01T02:00:00.000Z", "2026-05-25T02:00:00.000Z", "2026-06-05T02:00:00.000Z", "2026-06-13T02:00:00.000Z"];

  for (const customerId of [secondId, firstId]) {
    for (const createdAt of [...times, ...times]) {
      await insertDelivery({ db, customerId, amount: MAX_AMOUNT, createdAt });
    }
  }

  const page = await list();

  const buckets = { current: 4294967294, "7": 4294967294, "15": 4294967294, "30+": 4294967294 };
  const owed = { creditBalance: 17179869176, agingBucket: "30+", oldestUnpaidOn: "2026-04-01", buckets } as const;

  expect(page).toEqual({
    items: [toItem({ suffix: 5001, ...owed }), toItem({ suffix: 5002, ...owed })],
    total: 2,
    page: 1,
    pageSize: 25,
    totals: { balance: 34359738352, customers: 2, buckets: { current: 8589934588, "7": 8589934588, "15": 8589934588, "30+": 8589934588 } },
  });
});

test("answers zero totals when nobody owes", async () => {
  const page = await list();

  expect(page).toEqual({ items: [], total: 0, page: 1, pageSize: 25, totals: { balance: 0, customers: 0, buckets: NO_BUCKETS } });
});
