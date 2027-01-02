import { randomUUID } from "node:crypto";
import { rpcContract } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertDrawerParts } from "../../support/insertDrawerParts.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertSessionSale } from "../../support/insertSessionSale.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { insertVoidRefund } from "../../support/insertVoidRefund.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { toClosingContainer } from "../../support/toClosingContainer.ts";
import { toClosingSession } from "../../support/toClosingSession.ts";
import { toClosingStation } from "../../support/toClosingStation.ts";
import { toReportId } from "../../support/toReportId.ts";

const DATE = "2026-03-10";
const AT = "2026-03-10T02:00:00.000Z";
const DAY_BEFORE = "2026-03-09T02:00:00.000Z";
const DAY_AFTER = "2026-03-11T02:00:00.000Z";

const CORA_MORNING_ID = toReportId(201);
const BEN_OPEN_ID = toReportId(202);
const CORA_EVENING_ID = toReportId(203);
const TRIP_ID = toReportId(301);

const METHODS = ["cash", "e_wallet"] as const;
const PAYMENT_TYPES = ["cash", "e_wallet", "credit"] as const;
const BIG = 2_000_000_000;

let desk: Awaited<ReturnType<typeof openReportDesk>>;

const spend = (expense: Pick<Parameters<typeof insertExpense>[0], "amount" | "source" | "date" | "drawerSessionId" | "deletedAt">) =>
  insertExpense({ db: desk.db, id: randomUUID(), categoryId: desk.ids.category, paidBy: desk.ids.owner, date: DATE, ...expense });

const collect = (payment: Omit<Parameters<typeof insertPayment>[0], "db" | "customerId" | "createdAt"> & { createdAt?: string }) =>
  insertPayment({ db: desk.db, customerId: desk.ids.customer, createdAt: AT, ...payment });

const deliver = (delivery: Omit<Parameters<typeof insertTripDelivery>[0], "db" | "customerId" | "tripId">) =>
  insertTripDelivery({ db: desk.db, customerId: desk.ids.customer, tripId: TRIP_ID, createdAt: AT, ...delivery });

const move = (movement: Omit<Parameters<typeof insertMovementRow>[0], "db">) => insertMovementRow({ db: desk.db, ...movement });

const insertSessions = async () => {
  const { db, ids } = desk;

  await insertDrawerSession({
    db,
    id: CORA_MORNING_ID,
    cashierId: ids.cora,
    openedAt: "2026-03-10T00:00:00.000Z",
    closedAt: "2026-03-10T05:00:00.000Z",
    openingCash: 1_000_000,
    expectedCash: 1_319_000,
    countedCash: 1_318_400,
    variance: -777,
  });

  await insertDrawerParts({
    desk,
    sessionId: CORA_MORNING_ID,
    createdAt: AT,
    parts: {
      sales: [
        { amount: 200_000, paymentType: "cash" },
        { amount: 30_000, paymentType: "cash" },
        { amount: 4000, paymentType: "e_wallet" },
        { amount: 500, paymentType: "credit" },
      ],
      payments: [
        { amount: 60_000, method: "cash" },
        { amount: 7000, method: "cash" },
        { amount: 800, method: "cash" },
        { amount: 90, method: "e_wallet" },
        { amount: 1, method: "e_wallet" },
      ],
      deposits: [11_000],
      remittances: [12_000],
      expenses: [1300],
      depositRefunds: [140],
      voidRefunds: [15],
    },
  });

  await insertDrawerSession({ db, id: BEN_OPEN_ID, cashierId: ids.ben, openedAt: "2026-03-10T03:00:00.000Z", openingCash: 2_000_000, expectedCash: 555 });

  await insertDrawerParts({
    desk,
    sessionId: BEN_OPEN_ID,
    createdAt: AT,
    parts: {
      sales: [
        { amount: 310_000, paymentType: "cash" },
        { amount: 42_000, paymentType: "e_wallet" },
        { amount: 5300, paymentType: "e_wallet" },
        { amount: 6400, paymentType: "credit" },
        { amount: 75, paymentType: "credit" },
      ],
      payments: [
        { amount: 88_000, method: "cash" },
        { amount: 9100, method: "e_wallet" },
      ],
      deposits: [16_000],
      remittances: [17_500],
      expenses: [1800],
      depositRefunds: [190],
      voidRefunds: [26],
    },
  });

  await insertDrawerSession({
    db,
    id: CORA_EVENING_ID,
    cashierId: ids.cora,
    openedAt: "2026-03-10T06:00:00.000Z",
    closedAt: "2026-03-10T07:00:00.000Z",
    openingCash: 3000,
    countedCash: 3333,
    variance: 250,
  });
};

const insertMovements = async () => {
  const { ids } = desk;
  const customerId = ids.customer;
  const stock = { createdBy: ids.owner, type: "purchased", from: "external", to: "station", createdAt: DAY_BEFORE } as const;
  const sold = { type: "to_customer", isFull: true, from: "station", to: "customer", customerId } as const;
  const back = { type: "collected", isFull: false, from: "customer", to: "station", customerId } as const;
  const duringBoth = "2026-03-10T04:00:00.000Z";

  await move({ ...stock, containerType: "round", qty: 100, isFull: true });
  await move({ ...stock, containerType: "round", qty: 40, isFull: false });
  await move({ ...stock, containerType: "slim", qty: 50, isFull: true });
  await move({ ...sold, createdBy: ids.cora, containerType: "round", qty: 20, createdAt: duringBoth });
  await move({ ...sold, createdBy: ids.cora, containerType: "slim", qty: 1, createdAt: duringBoth });
  await move({ ...back, createdBy: ids.cora, containerType: "round", qty: 13, createdAt: duringBoth });
  await move({ ...sold, createdBy: ids.ben, containerType: "slim", qty: 5, createdAt: duringBoth });
  await move({ ...back, createdBy: ids.ben, containerType: "slim", qty: 3, createdAt: duringBoth });
};

const insertClosingDay = async () => {
  await insertSessions();
  await insertMovements();

  await deliver({ amount: 400_000, paymentType: "cash" });
  await deliver({ amount: 50_000, paymentType: "cash" });
  await deliver({ amount: 1, paymentType: "cash" });
  await deliver({ amount: 3000, paymentType: "e_wallet" });
  await deliver({ amount: 200, paymentType: "e_wallet" });
  await deliver({ amount: 60, paymentType: "credit" });

  await collect({ amount: 70_000, method: "cash" });
  await collect({ amount: 8000, method: "e_wallet" });
  await collect({ amount: 900, method: "e_wallet" });

  await spend({ amount: 5000 });
  await spend({ amount: 400 });
};

const toClosingDayReport = () => ({
  date: DATE,
  sessions: [
    {
      id: CORA_MORNING_ID,
      cashierId: desk.ids.cora,
      cashierName: "Cora Reyes",
      openedAt: "2026-03-10T00:00:00.000Z",
      closedAt: "2026-03-10T05:00:00.000Z",
      openingCash: 1_000_000,
      cashWalkIns: 230_000,
      cashDeposits: 11_000,
      cashPayments: 67_800,
      riderRemittances: 12_000,
      drawerExpenses: 1300,
      depositRefunds: 140,
      voidRefunds: 15,
      expectedCash: 1_319_000,
      countedCash: 1_318_400,
      variance: -777,
      walkInSales: { count: 4, cash: 230_000, eWallet: 4000, credit: 500, total: 234_500 },
      collections: { count: 5, cash: 67_800, eWallet: 91, total: 67_891 },
      containersOut: 21,
      containersIn: 13,
    },
    {
      id: BEN_OPEN_ID,
      cashierId: desk.ids.ben,
      cashierName: "Ben Uy",
      openedAt: "2026-03-10T03:00:00.000Z",
      closedAt: null,
      openingCash: 2_000_000,
      cashWalkIns: 310_000,
      cashDeposits: 16_000,
      cashPayments: 88_000,
      riderRemittances: 17_500,
      drawerExpenses: 1800,
      depositRefunds: 190,
      voidRefunds: 26,
      expectedCash: 2_429_484,
      countedCash: null,
      variance: null,
      walkInSales: { count: 5, cash: 310_000, eWallet: 47_300, credit: 6475, total: 363_775 },
      collections: { count: 2, cash: 88_000, eWallet: 9100, total: 97_100 },
      containersOut: 5,
      containersIn: 3,
    },
    {
      id: CORA_EVENING_ID,
      cashierId: desk.ids.cora,
      cashierName: "Cora Reyes",
      openedAt: "2026-03-10T06:00:00.000Z",
      closedAt: "2026-03-10T07:00:00.000Z",
      openingCash: 3000,
      cashWalkIns: 0,
      cashDeposits: 0,
      cashPayments: 0,
      riderRemittances: 0,
      drawerExpenses: 0,
      depositRefunds: 0,
      voidRefunds: 0,
      expectedCash: 3000,
      countedCash: 3333,
      variance: 250,
      walkInSales: { count: 0, cash: 0, eWallet: 0, credit: 0, total: 0 },
      collections: { count: 0, cash: 0, eWallet: 0, total: 0 },
      containersOut: 0,
      containersIn: 0,
    },
  ],
  station: {
    sessions: 3,
    openSessions: 1,
    openingCash: 3_003_000,
    walkInSales: { count: 9, cash: 540_000, eWallet: 51_300, credit: 6975, total: 598_275 },
    deliverySales: { count: 6, cash: 450_001, eWallet: 3200, credit: 60, total: 453_261 },
    collections: { count: 7, cash: 155_800, eWallet: 9191, total: 164_991 },
    ownerCollections: { count: 3, cash: 70_000, eWallet: 8900, total: 78_900 },
    cashWalkIns: 540_000,
    cashDeposits: 27_000,
    cashPayments: 155_800,
    riderRemittances: 29_500,
    drawerExpenses: 3100,
    ownerExpenses: 5400,
    depositRefunds: 330,
    voidRefunds: 41,
    expectedCash: 3_751_484,
    countedCash: 1_321_733,
    variance: -527,
    containersOut: 26,
    containersIn: 16,
  },
  containers: [
    { containerType: "round", openingFull: 100, openingEmpty: 40, out: 20, in: 13, closingFull: 80, closingEmpty: 53 },
    { containerType: "slim", openingFull: 50, openingEmpty: 0, out: 6, in: 3, closingFull: 44, closingEmpty: 3 },
  ],
});

beforeAll(async () => {
  desk = await openReportDesk();
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearReportRows(db);
  await insertTrip({ db, id: TRIP_ID, riderId: ids.rico, loadedAt: DAY_BEFORE });
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every number of the sessions, the station and the containers", async () => {
  await insertClosingDay();

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual(toClosingDayReport());
  expect(rpcContract.get_daily_closing_report.result.parse(report)).toEqual(report);
});

test("voided sales, deliveries and payments do not count", async () => {
  await insertClosingDay();

  for (const paymentType of PAYMENT_TYPES) {
    await insertSessionSale({ db: desk.db, sessionId: CORA_MORNING_ID, amount: 111, paymentType, createdAt: AT, voidedAt: AT });
    await deliver({ amount: 111, paymentType, voidedAt: AT });
  }

  for (const method of METHODS) {
    await collect({ amount: 111, method, source: "drawer", drawerSessionId: CORA_MORNING_ID, voidedAt: AT });
    await collect({ amount: 111, method, voidedAt: AT });
  }

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual(toClosingDayReport());
});

test("deleted expenses, refunds that are not cash and deposits of another kind do not count", async () => {
  const { db, ids } = desk;
  const entry = { db, customerId: ids.customer, drawerSessionId: BEN_OPEN_ID, amount: 111 };
  await insertClosingDay();
  await spend({ amount: 111, deletedAt: AT });
  await spend({ amount: 111, source: "drawer", drawerSessionId: BEN_OPEN_ID, deletedAt: AT });
  await insertVoidRefund({ db, sessionId: BEN_OPEN_ID, createdBy: ids.ben, amount: 111, createdAt: AT, method: "e_wallet" });
  await insertDepositEntry({ ...entry, kind: "collected", method: "e_wallet" });
  await insertDepositEntry({ ...entry, kind: "refunded", method: "e_wallet" });
  await insertDepositEntry({ ...entry, kind: "forfeited", method: "cash" });
  await insertDepositEntry({ ...entry, kind: "waived", method: "cash" });
  await insertTrip({ db, riderId: ids.rico, loadedAt: AT, drawerSessionId: BEN_OPEN_ID });

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual(toClosingDayReport());
});

test("payments of a trip, and money that belongs to no drawer or to a drawer of another day, do not count", async () => {
  const { db, ids } = desk;
  const otherId = toReportId(204);
  await insertClosingDay();

  await insertDrawerSession({
    db,
    id: otherId,
    cashierId: ids.cora,
    openedAt: DAY_BEFORE,
    closedAt: DAY_BEFORE,
    openingCash: 111,
    countedCash: 111,
    variance: 111,
  });

  await insertSessionSale({ db, sessionId: otherId, amount: 111, createdAt: AT });
  await collect({ amount: 111, source: "trip", tripId: TRIP_ID });
  await collect({ amount: 111, source: "drawer" });
  await collect({ amount: 111, source: "drawer", drawerSessionId: otherId });
  await spend({ amount: 111, source: "drawer" });
  await spend({ amount: 111, source: "drawer", drawerSessionId: otherId });
  await insertTrip({ db, riderId: ids.rico, loadedAt: AT, cashRemitted: 111 });

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual(toClosingDayReport());
});

test("deliveries, owner payments and owner expenses of other days do not count", async () => {
  await insertClosingDay();

  for (const createdAt of [DAY_BEFORE, DAY_AFTER]) {
    await deliver({ amount: 111, createdAt });
    await collect({ amount: 111, createdAt });
    await spend({ amount: 111, date: createdAt.slice(0, 10) });
  }

  const report = await desk.readClosing({ date: DATE });

  expect(report).toEqual(toClosingDayReport());
});

test("an owner payment tied to a drawer counts for both, an owner expense tied to a drawer only for the owner", async () => {
  const { db, ids } = desk;
  const times = { openedAt: "2026-03-10T00:00:00.000Z", closedAt: "2026-03-10T05:00:00.000Z" };
  await insertDrawerSession({ db, id: CORA_MORNING_ID, cashierId: ids.cora, ...times });
  await collect({ amount: 30, method: "cash", drawerSessionId: CORA_MORNING_ID });
  await spend({ amount: 7, drawerSessionId: CORA_MORNING_ID });

  const report = await desk.readClosing({ date: DATE });

  const collections = { count: 1, cash: 30, eWallet: 0, total: 30 };
  const session = { id: CORA_MORNING_ID, cashierId: ids.cora, cashierName: "Cora Reyes", ...times };

  expect(report).toEqual({
    date: DATE,
    sessions: [toClosingSession({ ...session, cashPayments: 30, expectedCash: 30, collections })],
    station: toClosingStation({ sessions: 1, cashPayments: 30, expectedCash: 30, collections, ownerCollections: collections, ownerExpenses: 7 }),
    containers: [toClosingContainer("round"), toClosingContainer("slim")],
  });
});

test("sums above the integer limit keep their value", async () => {
  const { db, ids } = desk;
  const openedAt = "2026-03-10T00:00:00.000Z";
  const closedAt = "2026-03-10T05:00:00.000Z";
  const twice = [BIG, BIG];
  const cora = { cashierId: ids.cora, cashierName: "Cora Reyes", openedAt };
  const closed = { openingCash: BIG, expectedCash: BIG, countedCash: BIG, variance: BIG };

  await insertDrawerSession({ db, id: BEN_OPEN_ID, cashierId: ids.ben, openedAt, openingCash: BIG });

  await insertDrawerParts({
    desk,
    sessionId: BEN_OPEN_ID,
    createdAt: AT,
    parts: {
      sales: PAYMENT_TYPES.flatMap((paymentType) => twice.map((amount) => ({ amount, paymentType }))),
      payments: METHODS.flatMap((method) => twice.map((amount) => ({ amount, method }))),
      deposits: twice,
      remittances: twice,
      expenses: twice,
      depositRefunds: twice,
      voidRefunds: twice,
    },
  });

  await insertDrawerSession({ db, id: toReportId(204), cashierId: ids.cora, openedAt, closedAt, ...closed });
  await insertDrawerSession({ db, id: toReportId(205), cashierId: ids.cora, openedAt, closedAt, ...closed });

  for (const amount of twice) {
    const moved = { createdBy: ids.ben, containerType: "round", qty: amount, isFull: true, createdAt: AT } as const;
    await move({ ...moved, type: "purchased", from: "external", to: "station" });
    await move({ ...moved, type: "damaged", from: "station", to: "external" });
    await spend({ amount });

    for (const paymentType of PAYMENT_TYPES) {
      await deliver({ amount, paymentType });
    }

    for (const method of METHODS) {
      await collect({ amount, method });
    }
  }

  const report = await desk.readClosing({ date: DATE });

  const sales = { count: 6, cash: 4_000_000_000, eWallet: 4_000_000_000, credit: 4_000_000_000, total: 12_000_000_000 };
  const collections = { count: 4, cash: 4_000_000_000, eWallet: 4_000_000_000, total: 8_000_000_000 };

  const parts = {
    cashWalkIns: 4_000_000_000,
    cashDeposits: 4_000_000_000,
    cashPayments: 4_000_000_000,
    riderRemittances: 4_000_000_000,
    drawerExpenses: 4_000_000_000,
    depositRefunds: 4_000_000_000,
    voidRefunds: 4_000_000_000,
    walkInSales: sales,
    collections,
    containersOut: 4_000_000_000,
    containersIn: 4_000_000_000,
  };

  expect(report).toEqual({
    date: DATE,
    sessions: [
      toClosingSession({
        id: BEN_OPEN_ID,
        cashierId: ids.ben,
        cashierName: "Ben Uy",
        openedAt,
        closedAt: null,
        openingCash: 2_000_000_000,
        expectedCash: 6_000_000_000,
        ...parts,
      }),
      toClosingSession({ id: toReportId(204), ...cora, closedAt, ...closed }),
      toClosingSession({ id: toReportId(205), ...cora, closedAt, ...closed }),
    ],
    station: {
      sessions: 3,
      openSessions: 1,
      openingCash: 6_000_000_000,
      expectedCash: 10_000_000_000,
      countedCash: 4_000_000_000,
      variance: 4_000_000_000,
      deliverySales: sales,
      ownerCollections: collections,
      ownerExpenses: 4_000_000_000,
      ...parts,
    },
    containers: [toClosingContainer("round", { out: 4_000_000_000, in: 4_000_000_000 }), toClosingContainer("slim")],
  });

  expect(rpcContract.get_daily_closing_report.result.parse(report)).toEqual(report);
});
