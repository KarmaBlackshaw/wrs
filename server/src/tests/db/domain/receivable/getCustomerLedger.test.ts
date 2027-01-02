import type { TLedgerKind, TLedgerQuery, TLedgerRefType } from "@wrs/contract/receivable";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCustomerLedger } from "../../../../domain/receivable/getCustomerLedger.ts";
import { FIRST_INSTANT_OF_TODAY_IN_MANILA } from "../../support/agingEdges.ts";
import { clearReceivables } from "../../support/clearReceivables.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertDeliveryLine } from "../../support/insertDeliveryLine.ts";
import { insertNamedCustomer } from "../../support/insertNamedCustomer.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const DEFAULT_LIMIT = 41113;
const MAX_AMOUNT = 2147483647;
const NO_BUCKETS = { current: 0, "7": 0, "15": 0, "30+": 0 };

const toTestId = (suffix: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;

const ALKALINE_ID = toTestId(9002);
const PURIFIED_ID = toTestId(9001);
const LOW_TWIN_ID = toTestId(9003);
const HIGH_TWIN_ID = toTestId(9004);
const BANANA_ID = toTestId(9005);
const APPLE_ID = toTestId(9006);

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const ledger = (id: string | null, query: TLedgerQuery = {}) =>
  runHandler({ db: seeded.db, actorId: ownerId, now: FIRST_INSTANT_OF_TODAY_IN_MANILA, run: (ctx) => getCustomerLedger(ctx, { id, query }) });

const addCustomer = async (suffix: number) => {
  const id = toTestId(suffix);
  await insertNamedCustomer({ db: seeded.db, id, firstName: "Rosa", lastName: "Lim" });

  return id;
};

const addSaleLine = async ({ saleId, productId, qty }: { saleId: string; productId: string; qty: number }) => {
  await seeded.db.insertInto("walk_in_sale_lines").values({ sale_id: saleId, product_id: productId, qty, unit_price: 2500 }).execute();
};

type TEntryOptions = {
  suffix: number;
  refType: TLedgerRefType;
  kind: TLedgerKind;
  occurredAt: string;
  description: string;
  charge?: number;
  credit?: number;
  openAmount?: number;
  balance: number;
};

const toEntry = ({ suffix, charge = 0, credit = 0, openAmount, ...entry }: TEntryOptions) => ({
  id: toTestId(suffix),
  ...entry,
  charge,
  credit,
  openAmount: openAmount ?? null,
});

const toSummary = (suffix: number) => ({
  customerId: toTestId(suffix),
  name: "Rosa Lim",
  phone: `5f000000${suffix}`,
  creditLimit: DEFAULT_LIMIT,
});

const EMPTY_SUMMARY = { creditBalance: 0, agingBucket: null, oldestUnpaidOn: null, lastPaymentAt: null, buckets: NO_BUCKETS };

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertSetting({ db, key: "customer.creditLimit", value: DEFAULT_LIMIT, effectiveFrom: "2026-06-14T16:00:00.000Z" });
  await insertProduct({ db, id: ALKALINE_ID, name: "Alkaline Round" });
  await insertProduct({ db, id: PURIFIED_ID, name: "Purified Slim" });
  await insertProduct({ db, id: HIGH_TWIN_ID, name: "Twin" });
  await insertProduct({ db, id: LOW_TWIN_ID, name: "Twin" });
  await insertProduct({ db, id: BANANA_ID, name: "Banana" });
  await insertProduct({ db, id: APPLE_ID, name: "apple" });
  await addCustomer(6001);
  await addCustomer(6002);
});

beforeEach(async () => {
  await clearReceivables(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

const addFourSources = async () => {
  const { db } = seeded;
  const customerId = toTestId(6001);
  const otherId = toTestId(6002);
  const voidedAt = "2026-06-14T01:00:00.000Z";
  await insertDelivery({ db, customerId, id: toTestId(6101), amount: 2003, createdAt: "2026-05-01T02:00:00.000Z" });
  await insertDeliveryLine({ db, deliveryId: toTestId(6101), productId: PURIFIED_ID, qty: 3 });
  await insertDeliveryLine({ db, deliveryId: toTestId(6101), productId: ALKALINE_ID, qty: 2 });
  await insertWalkInSale({ db, customerId, id: toTestId(6102), amount: 1009, createdAt: "2026-06-01T02:00:00.000Z" });
  await addSaleLine({ saleId: toTestId(6102), productId: PURIFIED_ID, qty: 5 });

  await insertCreditAdjustment({
    db,
    customerId,
    id: toTestId(6103),
    amount: 503,
    reason: "Old balance",
    createdAt: "2026-06-08T02:00:00.000Z",
  });

  await insertPayment({ db, customerId, id: toTestId(6104), amount: 307, method: "cash", createdAt: "2026-06-10T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6105), amount: -211, reason: "Goodwill", createdAt: "2026-06-11T02:00:00.000Z" });
  await insertPayment({ db, customerId, id: toTestId(6106), amount: 1201, method: "e_wallet", createdAt: "2026-06-12T02:00:00.000Z" });
  await insertDelivery({ db, customerId, id: toTestId(6107), amount: 401, createdAt: "2026-06-20T02:00:00.000Z" });

  await insertDelivery({ db, customerId, amount: 1000003, createdAt: "2026-05-02T02:00:00.000Z", voidedAt });
  await insertDelivery({ db, customerId, amount: 1000033, createdAt: "2026-05-03T02:00:00.000Z", paymentType: "cash" });
  await insertWalkInSale({ db, customerId, amount: 1000037, createdAt: "2026-05-04T02:00:00.000Z", voidedAt });
  await insertWalkInSale({ db, customerId, amount: 1000039, createdAt: "2026-05-05T02:00:00.000Z", paymentType: "cash" });
  await insertWalkInSale({ db, amount: 1000081, createdAt: "2026-05-06T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 1000099, createdAt: "2026-06-13T02:00:00.000Z", voidedAt });
  await insertDelivery({ db, customerId: otherId, amount: 1000117, createdAt: "2026-05-07T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId: otherId, id: toTestId(6101), amount: 1000121, createdAt: "2026-05-08T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId: otherId, amount: 1000133, createdAt: "2026-05-09T02:00:00.000Z" });
  await insertPayment({ db, customerId: otherId, amount: 13, createdAt: "2026-06-13T04:00:00.000Z" });

  await db.updateTable("deliveries").set({ updated_at: "2026-06-14T00:00:00.000Z" }).where("id", "=", toTestId(6101)).execute();
  await db.updateTable("payments").set({ updated_at: "2026-06-14T00:00:00.000Z" }).where("id", "=", toTestId(6104)).execute();
};

const FOUR_SOURCES = [
  toEntry({
    suffix: 6107,
    refType: "delivery",
    kind: "charge",
    occurredAt: "2026-06-20T02:00:00.000Z",
    description: "Delivery",
    charge: 401,
    openAmount: 401,
    balance: 2197,
  }),
  toEntry({
    suffix: 6106,
    refType: "payment",
    kind: "payment",
    occurredAt: "2026-06-12T02:00:00.000Z",
    description: "Payment (e-wallet)",
    credit: 1201,
    balance: 1796,
  }),
  toEntry({
    suffix: 6105,
    refType: "adjustment",
    kind: "adjustment",
    occurredAt: "2026-06-11T02:00:00.000Z",
    description: "Adjustment: Goodwill",
    credit: 211,
    balance: 2997,
  }),
  toEntry({
    suffix: 6104,
    refType: "payment",
    kind: "payment",
    occurredAt: "2026-06-10T02:00:00.000Z",
    description: "Payment (cash)",
    credit: 307,
    balance: 3208,
  }),
  toEntry({
    suffix: 6103,
    refType: "adjustment",
    kind: "adjustment",
    occurredAt: "2026-06-08T02:00:00.000Z",
    description: "Adjustment: Old balance",
    charge: 503,
    openAmount: 503,
    balance: 3515,
  }),
  toEntry({
    suffix: 6102,
    refType: "walk_in_sale",
    kind: "charge",
    occurredAt: "2026-06-01T02:00:00.000Z",
    description: "Walk-in sale: 5 x Purified Slim",
    charge: 1009,
    openAmount: 1009,
    balance: 3012,
  }),
  toEntry({
    suffix: 6101,
    refType: "delivery",
    kind: "charge",
    occurredAt: "2026-05-01T02:00:00.000Z",
    description: "Delivery: 2 x Alkaline Round, 3 x Purified Slim",
    charge: 2003,
    openAmount: 284,
    balance: 2003,
  }),
];

const FOUR_SOURCES_SUMMARY = {
  ...toSummary(6001),
  creditBalance: 2197,
  agingBucket: "30+",
  oldestUnpaidOn: "2026-05-01",
  lastPaymentAt: "2026-06-12T02:00:00.000Z",
  buckets: { current: 401, "7": 1512, "15": 0, "30+": 284 },
};

test("lists the four sources of one customer, newest first, with the running balance and the summary", async () => {
  await addFourSources();

  const page = await ledger(toTestId(6001));

  expect(page).toEqual({ items: FOUR_SOURCES, total: 7, page: 1, pageSize: 25, summary: FOUR_SOURCES_SUMMARY });
});

test.each([
  { page: 1, from: 0, to: 3 },
  { page: 2, from: 3, to: 6 },
  { page: 3, from: 6, to: 7 },
  { page: 4, from: 7, to: 7 },
])("page $page of three keeps the balances and the summary", async ({ page, from, to }) => {
  await addFourSources();

  const answer = await ledger(toTestId(6001), { page, pageSize: 3 });

  expect(answer).toEqual({ items: FOUR_SOURCES.slice(from, to), total: 7, page, pageSize: 3, summary: FOUR_SOURCES_SUMMARY });
});

test("orders rows of one time: delivery and sale by id, then adjustments as saved, then payments by id", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6200);
  const createdAt = "2026-06-01T02:00:00.000Z";
  await insertDelivery({ db, customerId, id: toTestId(6303), amount: 107, createdAt });
  await insertWalkInSale({ db, customerId, id: toTestId(6302), amount: 103, createdAt });
  await insertDelivery({ db, customerId, id: toTestId(6301), amount: 101, createdAt });
  await insertPayment({ db, customerId, id: toTestId(6202), amount: 19, createdAt });
  await insertPayment({ db, customerId, id: toTestId(6201), amount: 17, createdAt });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6206), amount: 109, reason: "First", createdAt });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6205), amount: -13, reason: "Second", createdAt });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6204), amount: 127, reason: "Third", createdAt });

  const page = await ledger(customerId);

  const charged = { kind: "charge", occurredAt: createdAt } as const;
  const adjusted = { refType: "adjustment", kind: "adjustment", occurredAt: createdAt } as const;
  const paid = { refType: "payment", kind: "payment", occurredAt: createdAt, description: "Payment (cash)" } as const;

  expect(page.items).toEqual([
    toEntry({ suffix: 6202, ...paid, credit: 19, balance: 498 }),
    toEntry({ suffix: 6201, ...paid, credit: 17, balance: 517 }),
    toEntry({ suffix: 6204, ...adjusted, description: "Adjustment: Third", charge: 127, openAmount: 127, balance: 534 }),
    toEntry({ suffix: 6205, ...adjusted, description: "Adjustment: Second", credit: 13, balance: 407 }),
    toEntry({ suffix: 6206, ...adjusted, description: "Adjustment: First", charge: 109, openAmount: 109, balance: 420 }),
    toEntry({ suffix: 6303, ...charged, refType: "delivery", description: "Delivery", charge: 107, openAmount: 107, balance: 311 }),
    toEntry({ suffix: 6302, ...charged, refType: "walk_in_sale", description: "Walk-in sale", charge: 103, openAmount: 103, balance: 204 }),
    toEntry({ suffix: 6301, ...charged, refType: "delivery", description: "Delivery", charge: 101, openAmount: 52, balance: 101 }),
  ]);
});

test("gives an open amount of 0 to a paid charge and none to a payment or a lowering adjustment", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6400);
  await insertDelivery({ db, customerId, id: toTestId(6401), amount: 101, createdAt: "2026-06-01T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6402), amount: 103, reason: "Up", createdAt: "2026-06-02T02:00:00.000Z" });
  await insertPayment({ db, customerId, id: toTestId(6403), amount: 101, createdAt: "2026-06-03T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, id: toTestId(6404), amount: -3, reason: "Down", createdAt: "2026-06-04T02:00:00.000Z" });

  const page = await ledger(customerId);

  expect(page.items.map(({ openAmount }) => openAmount)).toEqual([null, null, 100, 0]);
});

test("describes a charge with its own lines, by product name and then product id", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6500);
  await insertDelivery({ db, customerId, id: toTestId(6501), amount: 101, createdAt: "2026-06-01T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId, id: toTestId(6502), amount: 103, createdAt: "2026-06-02T02:00:00.000Z" });
  await insertDelivery({ db, customerId, id: toTestId(6503), amount: 107, createdAt: "2026-06-03T02:00:00.000Z" });
  await insertDeliveryLine({ db, deliveryId: toTestId(6503), productId: HIGH_TWIN_ID, qty: 2 });
  await insertDeliveryLine({ db, deliveryId: toTestId(6503), productId: LOW_TWIN_ID, qty: 3 });
  await insertWalkInSale({ db, customerId, id: toTestId(6504), amount: 109, createdAt: "2026-06-04T02:00:00.000Z" });
  await addSaleLine({ saleId: toTestId(6504), productId: BANANA_ID, qty: 7 });
  await addSaleLine({ saleId: toTestId(6504), productId: APPLE_ID, qty: 4 });

  const page = await ledger(customerId);

  expect(page.items.map(({ description }) => description)).toEqual([
    "Walk-in sale: 4 x apple, 7 x Banana",
    "Delivery: 3 x Twin, 2 x Twin",
    "Walk-in sale",
    "Delivery",
  ]);
});

test("shows a balance below 0 with no bucket", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6600);
  const createdAt = "2026-06-01T02:00:00.000Z";
  await insertPayment({ db, customerId, id: toTestId(6601), amount: 97, createdAt });

  const page = await ledger(customerId);

  expect(page).toEqual({
    items: [
      toEntry({
        suffix: 6601,
        refType: "payment",
        kind: "payment",
        occurredAt: createdAt,
        description: "Payment (cash)",
        credit: 97,
        balance: -97,
      }),
    ],
    total: 1,
    page: 1,
    pageSize: 25,
    summary: { ...toSummary(6600), ...EMPTY_SUMMARY, creditBalance: -97, lastPaymentAt: createdAt },
  });
});

test("answers a customer who owes 0, and one without any entry", async () => {
  const { db } = seeded;
  const paidId = await addCustomer(6700);
  const newId = await addCustomer(6800);
  const createdAt = "2026-06-01T02:00:00.000Z";
  await insertDelivery({ db, customerId: paidId, amount: 89, createdAt });
  await insertPayment({ db, customerId: paidId, amount: 89, createdAt });

  const paid = await ledger(paidId);
  const empty = await ledger(newId);

  expect(paid.total).toBe(2);
  expect(paid.summary).toEqual({ ...toSummary(6700), ...EMPTY_SUMMARY, lastPaymentAt: createdAt });
  expect(empty).toEqual({ items: [], total: 0, page: 1, pageSize: 25, summary: { ...toSummary(6800), ...EMPTY_SUMMARY } });
});

test("adds up a running balance above 2147483647", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6900);
  await insertDelivery({ db, customerId, amount: MAX_AMOUNT, createdAt: "2026-06-01T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount: MAX_AMOUNT, createdAt: "2026-06-02T02:00:00.000Z" });

  const page = await ledger(customerId);

  expect(page.items.map(({ balance }) => balance)).toEqual([4294967294, MAX_AMOUNT]);
  expect(page.summary.creditBalance).toBe(4294967294);
});

test.each([{ id: null }, { id: toTestId(6999) }])("answers 404 for the customer $id", async ({ id }) => {
  const call = ledger(id);

  await expect(call).rejects.toHaveProperty("statusCode", 404);
  await expect(call).rejects.toHaveProperty("body", { code: "not_found", message: "Customer not found." });
});

test("lists two walk-in products of one name by product id", async () => {
  const { db } = seeded;
  const customerId = await addCustomer(6950);
  await insertWalkInSale({ db, customerId, id: toTestId(6951), amount: 113, createdAt: "2026-06-05T02:00:00.000Z" });
  await addSaleLine({ saleId: toTestId(6951), productId: HIGH_TWIN_ID, qty: 5 });
  await addSaleLine({ saleId: toTestId(6951), productId: LOW_TWIN_ID, qty: 6 });

  const page = await ledger(customerId);

  expect(page.items.map(({ description }) => description)).toEqual(["Walk-in sale: 6 x Twin, 5 x Twin"]);
});
