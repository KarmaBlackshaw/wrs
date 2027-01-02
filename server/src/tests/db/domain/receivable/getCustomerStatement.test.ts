import type { TStatementEntry, TStatementQuery } from "@wrs/contract/receivable";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { getCustomerStatement } from "../../../../domain/receivable/getCustomerStatement.ts";
import { AGING_EDGES } from "../../support/agingEdges.ts";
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
import { runRpc } from "../../support/runRpc.ts";

const NOW = new Date("2026-07-15T03:00:00.000Z");
const DEFAULT_LIMIT = 41113;
const MAX_AMOUNT = 2147483647;
const MAY = { from: "2026-05-01", to: "2026-05-31" };

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const toTestId = (suffix: number) => `7a1e0c52-0b0d-4c1e-9d3a-5f000000${suffix}`;

const read = ({ id, query, now = NOW }: { id: string | null; query: TStatementQuery; now?: Date }) =>
  runHandler({ db: seeded.db, actorId: ownerId, now, run: (ctx) => getCustomerStatement(ctx, { id, query }) });

const addCustomer = async (suffix: number, creditLimit?: number) => {
  const id = toTestId(suffix);
  await insertNamedCustomer({ db: seeded.db, id, firstName: "Carmen", lastName: "Dizon", creditLimit });

  return id;
};

const toCustomerPart = (suffix: number, creditLimit = DEFAULT_LIMIT) => ({
  customerId: toTestId(suffix),
  name: "Carmen Dizon",
  phone: `5f000000${suffix}`,
  creditLimit,
});

type TEntryOptions = Pick<TStatementEntry, "refType" | "kind" | "occurredAt" | "description" | "balance"> & {
  suffix: number;
  charge?: number;
  credit?: number;
};

const toEntry = ({ suffix, charge = 0, credit = 0, ...entry }: TEntryOptions) => ({ id: toTestId(suffix), ...entry, charge, credit });

const toAging = ({ current = 0, week = 0, fortnight = 0, month = 0 }) => [
  { bucket: "current", total: current },
  { bucket: "7", total: week },
  { bucket: "15", total: fortnight },
  { bucket: "30+", total: month },
];

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertSetting({ db, key: "customer.creditLimit", value: DEFAULT_LIMIT, effectiveFrom: "2026-06-01T00:00:00.000Z" });
  await addCustomer(7001, 150001);
  await addCustomer(7002);
});

beforeEach(async () => {
  await clearReceivables(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

const addMayRows = async () => {
  const { db } = seeded;
  const customerId = toTestId(7001);
  const otherId = toTestId(7002);
  const firstAfter = "2026-05-31T16:00:00.000Z";
  const lastInside = "2026-05-31T15:59:59.999Z";
  const voidedLater = "2026-06-15T02:00:00.000Z";
  await insertPayment({ db, customerId, amount: 101, createdAt: "2026-04-29T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount: 1009, createdAt: "2026-04-30T15:59:59.999Z" });

  await insertDelivery({ db, customerId, id: toTestId(7101), amount: 503, createdAt: "2026-04-30T16:00:00.000Z" });
  await insertWalkInSale({ db, customerId, id: toTestId(7102), amount: 211, createdAt: "2026-05-10T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, id: toTestId(7103), amount: -53, reason: "Goodwill", createdAt: "2026-05-15T02:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId, id: toTestId(7104), amount: 67, reason: "Old balance", createdAt: "2026-05-20T02:00:00.000Z" });
  await insertPayment({ db, customerId, id: toTestId(7105), amount: 401, method: "e_wallet", createdAt: "2026-05-25T02:00:00.000Z" });
  await insertDelivery({ db, customerId, id: toTestId(7106), amount: 89, createdAt: lastInside });
  await insertPayment({ db, customerId, id: toTestId(7107), amount: 307, createdAt: lastInside });

  await insertDelivery({ db, customerId, amount: 997, createdAt: firstAfter });
  await insertWalkInSale({ db, customerId, amount: 991, createdAt: firstAfter });
  await insertCreditAdjustment({ db, customerId, amount: 983, createdAt: firstAfter });
  await insertCreditAdjustment({ db, customerId, amount: -977, createdAt: firstAfter });
  await insertPayment({ db, customerId, amount: 971, createdAt: firstAfter });

  await insertDelivery({ db, customerId, amount: 1000003, createdAt: "2026-05-12T02:00:00.000Z", voidedAt: voidedLater });
  await insertDelivery({ db, customerId, amount: 1000033, createdAt: "2026-05-12T03:00:00.000Z", paymentType: "cash" });
  await insertWalkInSale({ db, customerId, amount: 1000037, createdAt: "2026-05-12T04:00:00.000Z", voidedAt: voidedLater });
  await insertWalkInSale({ db, customerId, amount: 1000039, createdAt: "2026-05-12T05:00:00.000Z", paymentType: "cash" });
  await insertPayment({ db, customerId, amount: 1000081, createdAt: "2026-05-13T02:00:00.000Z", voidedAt: voidedLater });
  await insertDelivery({ db, customerId: otherId, amount: 1000099, createdAt: "2026-05-14T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId: otherId, amount: 1000117, createdAt: "2026-05-14T03:00:00.000Z" });
  await insertCreditAdjustment({ db, customerId: otherId, amount: 1000121, createdAt: "2026-05-14T04:00:00.000Z" });
  await insertPayment({ db, customerId: otherId, amount: 13, createdAt: "2026-05-14T05:00:00.000Z" });

  await db.updateTable("deliveries").set({ updated_at: "2026-06-14T00:00:00.000Z" }).where("id", "=", toTestId(7101)).execute();
};

const LAST_DELIVERY = toEntry({
  suffix: 7106,
  refType: "delivery",
  kind: "charge",
  occurredAt: "2026-05-31T15:59:59.999Z",
  description: "Delivery",
  charge: 89,
  balance: 1324,
});

const LAST_PAYMENT = toEntry({
  suffix: 7107,
  refType: "payment",
  kind: "payment",
  occurredAt: "2026-05-31T15:59:59.999Z",
  description: "Payment (cash)",
  credit: 307,
  balance: 1017,
});

const MAY_AGING = toAging({ current: 89, week: 67, fortnight: 211, month: 650 });

test("states a month from its first to its last Manila millisecond, as it stood at its end", async () => {
  await addMayRows();

  const statement = await read({ id: toTestId(7001), query: MAY });

  expect(statement).toEqual({
    customer: toCustomerPart(7001, 150001),
    ...MAY,
    openingBalance: 908,
    totalCharges: 870,
    totalCredits: 761,
    closingBalance: 1017,
    entries: [
      toEntry({
        suffix: 7101,
        refType: "delivery",
        kind: "charge",
        occurredAt: "2026-04-30T16:00:00.000Z",
        description: "Delivery",
        charge: 503,
        balance: 1411,
      }),
      toEntry({
        suffix: 7102,
        refType: "walk_in_sale",
        kind: "charge",
        occurredAt: "2026-05-10T02:00:00.000Z",
        description: "Walk-in sale",
        charge: 211,
        balance: 1622,
      }),
      toEntry({
        suffix: 7103,
        refType: "adjustment",
        kind: "adjustment",
        occurredAt: "2026-05-15T02:00:00.000Z",
        description: "Adjustment: Goodwill",
        credit: 53,
        balance: 1569,
      }),
      toEntry({
        suffix: 7104,
        refType: "adjustment",
        kind: "adjustment",
        occurredAt: "2026-05-20T02:00:00.000Z",
        description: "Adjustment: Old balance",
        charge: 67,
        balance: 1636,
      }),
      toEntry({
        suffix: 7105,
        refType: "payment",
        kind: "payment",
        occurredAt: "2026-05-25T02:00:00.000Z",
        description: "Payment (e-wallet)",
        credit: 401,
        balance: 1235,
      }),
      LAST_DELIVERY,
      LAST_PAYMENT,
    ],
    aging: MAY_AGING,
    generatedAt: "2026-07-15T03:00:00.000Z",
  });
});

test("ages and adds up only the rows of the customer", async () => {
  await addMayRows();

  const statement = await read({ id: toTestId(7002), query: MAY });

  expect(statement.closingBalance).toBe(3000324);
  expect(statement.aging).toEqual(toAging({ fortnight: 3000324 }));
});

test("states one day, with everything before it in the opening balance", async () => {
  await addMayRows();
  const query = { from: "2026-05-31", to: "2026-05-31" };

  const statement = await read({ id: toTestId(7001), query });

  expect(statement).toEqual({
    customer: toCustomerPart(7001, 150001),
    ...query,
    openingBalance: 1235,
    totalCharges: 89,
    totalCredits: 307,
    closingBalance: 1017,
    entries: [LAST_DELIVERY, LAST_PAYMENT],
    aging: MAY_AGING,
    generatedAt: "2026-07-15T03:00:00.000Z",
  });
});

test.each([
  { to: "2026-07-19", closingBalance: 61, balances: [61], aging: toAging({ week: 61 }) },
  { to: "2026-07-31", closingBalance: 121, balances: [61, 128, 121], aging: toAging({ week: 67, fortnight: 54 }) },
])("a statement to $to ends at that day and not at now", async ({ to, closingBalance, balances, aging }) => {
  const { db } = seeded;
  const customerId = toTestId(7001);
  await insertDelivery({ db, customerId, amount: 61, createdAt: "2026-07-10T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount: 67, createdAt: "2026-07-20T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 7, createdAt: "2026-07-21T02:00:00.000Z" });

  const statement = await read({ id: customerId, query: { from: "2026-07-01", to } });

  expect(statement.entries.map(({ balance }) => balance)).toEqual(balances);
  expect(statement.closingBalance).toBe(closingBalance);
  expect(statement.aging).toEqual(aging);
});

test("ages each charge on the last day of the period and not today", async () => {
  const { db } = seeded;
  const customerId = toTestId(7001);

  for (const { days, createdAt, amount } of AGING_EDGES) {
    await insertDelivery({ db, customerId, id: toTestId(7300 + days), amount, createdAt });
  }

  const statement = await read({ id: customerId, query: { from: "2026-05-01", to: "2026-06-15" }, now: new Date("2026-09-01T03:00:00.000Z") });

  expect(statement.aging).toEqual(toAging({ current: 204, week: 216, fortnight: 240, month: 131 }));
  expect(statement.entries.map(({ balance }) => balance)).toEqual([131, 258, 371, 480, 587, 690, 791]);
  expect([statement.openingBalance, statement.totalCharges, statement.closingBalance]).toEqual([0, 791, 791]);
});

test("states a period without movement", async () => {
  const { db } = seeded;
  const customerId = toTestId(7002);
  await insertDelivery({ db, customerId, amount: 211, createdAt: "2026-03-10T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount: 11, createdAt: "2026-03-11T02:00:00.000Z" });
  const query = { from: "2026-04-01", to: "2026-04-30" };

  const statement = await read({ id: customerId, query });

  expect(statement).toEqual({
    customer: toCustomerPart(7002),
    ...query,
    openingBalance: 200,
    totalCharges: 0,
    totalCredits: 0,
    closingBalance: 200,
    entries: [],
    aging: toAging({ month: 200 }),
    generatedAt: "2026-07-15T03:00:00.000Z",
  });
});

test("states a customer without any entry", async () => {
  const customerId = await addCustomer(7400);

  const statement = await read({ id: customerId, query: MAY });

  expect(statement).toEqual({
    customer: toCustomerPart(7400),
    ...MAY,
    openingBalance: 0,
    totalCharges: 0,
    totalCredits: 0,
    closingBalance: 0,
    entries: [],
    aging: toAging({}),
    generatedAt: "2026-07-15T03:00:00.000Z",
  });
});

test("adds up every sum above 2147483647", async () => {
  const { db } = seeded;
  const customerId = toTestId(7002);
  const amount = MAX_AMOUNT;
  await insertDelivery({ db, customerId, amount, createdAt: "2026-04-01T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount, createdAt: "2026-04-02T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount, createdAt: "2026-05-10T02:00:00.000Z" });
  await insertDelivery({ db, customerId, amount, createdAt: "2026-05-11T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount, createdAt: "2026-05-20T02:00:00.000Z" });
  await insertPayment({ db, customerId, amount, createdAt: "2026-05-21T02:00:00.000Z" });

  const statement = await read({ id: customerId, query: MAY });

  expect([statement.openingBalance, statement.totalCharges, statement.totalCredits, statement.closingBalance]).toEqual([
    4294967294, 4294967294, 4294967294, 4294967294,
  ]);

  expect(statement.entries.map(({ balance }) => balance)).toEqual([6442450941, 8589934588, 6442450941, 4294967294]);
  expect(statement.aging).toEqual(toAging({ fortnight: 4294967294 }));
});

test.each([{ id: null }, { id: toTestId(7999) }])("answers 404 for the customer $id", async ({ id }) => {
  const call = read({ id, query: MAY });

  await expect(call).rejects.toHaveProperty("statusCode", 404);
  await expect(call).rejects.toHaveProperty("body", { code: "not_found", message: "Customer not found." });
});

test("refuses a bad period before it looks for the customer", async () => {
  const rawArgs = { id: toTestId(7999), query: { from: "2026-05-02", to: "2026-05-01" } };

  const call = runRpc({ db: seeded.db, fn: "get_customer_statement", rawArgs, actorId: ownerId, now: NOW });

  await expect(call).rejects.toHaveProperty("statusCode", 400);
  await expect(call).rejects.toHaveProperty("body", { code: "validation", message: "Some fields are invalid.", details: { field: "to" } });
});
