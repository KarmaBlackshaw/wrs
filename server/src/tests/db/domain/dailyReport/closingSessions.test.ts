import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertDrawerParts } from "../../support/insertDrawerParts.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { toClosingContainer } from "../../support/toClosingContainer.ts";
import { toClosingSession } from "../../support/toClosingSession.ts";
import { toClosingStation } from "../../support/toClosingStation.ts";
import { toReportId } from "../../support/toReportId.ts";

const DATE = "2026-03-10";
const FIRST_ID = toReportId(201);
const SECOND_ID = toReportId(202);
const THIRD_ID = toReportId(209);

let desk: Awaited<ReturnType<typeof openReportDesk>>;

type TFlow = { createdAt: string; qty: number; createdBy?: string };

const sendOut = ({ createdBy = desk.ids.cora, ...flow }: TFlow) =>
  insertMovementRow({ db: desk.db, type: "damaged", containerType: "round", isFull: true, from: "station", to: "external", createdBy, ...flow });

const takeIn = ({ createdBy = desk.ids.cora, ...flow }: TFlow) =>
  insertMovementRow({ db: desk.db, type: "purchased", containerType: "round", isFull: true, from: "external", to: "station", createdBy, ...flow });

beforeAll(async () => {
  desk = await openReportDesk();
});

beforeEach(async () => {
  await clearReportRows(desk.db);
});

afterAll(async () => {
  await desk.db.destroy();
});

test("a session opened before midnight and closed after it belongs whole to the day it opened", async () => {
  const { db, ids } = desk;
  const times = { openedAt: "2026-03-10T15:30:00.000Z", closedAt: "2026-03-10T17:00:00.000Z" };
  const beforeMidnight = "2026-03-10T15:45:00.000Z";
  const afterMidnight = "2026-03-10T16:30:00.000Z";
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, ...times });

  await insertDrawerParts({
    desk,
    sessionId: FIRST_ID,
    createdAt: beforeMidnight,
    parts: { sales: [{ amount: 1, paymentType: "cash" }], payments: [{ amount: 20, method: "cash" }] },
  });

  await insertDrawerParts({
    desk,
    sessionId: FIRST_ID,
    createdAt: afterMidnight,
    parts: { sales: [{ amount: 300, paymentType: "cash" }], payments: [{ amount: 4000, method: "cash" }], remittances: [50_000], expenses: [600_000] },
  });

  await sendOut({ createdAt: beforeMidnight, qty: 1 });
  await sendOut({ createdAt: afterMidnight, qty: 20 });
  await takeIn({ createdAt: beforeMidnight, qty: 300 });
  await takeIn({ createdAt: afterMidnight, qty: 4000 });

  const openingDay = await desk.readClosing({ date: DATE });
  const nextDay = await desk.readClosing({ date: "2026-03-11" });

  const amounts = {
    cashWalkIns: 301,
    cashPayments: 4020,
    riderRemittances: 50_000,
    drawerExpenses: 600_000,
    expectedCash: -545_679,
    walkInSales: { count: 2, cash: 301, eWallet: 0, credit: 0, total: 301 },
    collections: { count: 2, cash: 4020, eWallet: 0, total: 4020 },
    containersOut: 21,
    containersIn: 4300,
  };

  expect(openingDay).toEqual({
    date: DATE,
    sessions: [toClosingSession({ id: FIRST_ID, cashierId: ids.cora, cashierName: "Cora Reyes", ...times, ...amounts })],
    station: toClosingStation({ sessions: 1, ...amounts }),
    containers: [toClosingContainer("round", { out: 1, in: 300, closingFull: 299 }), toClosingContainer("slim")],
  });

  expect(nextDay).toEqual({
    date: "2026-03-11",
    sessions: [],
    station: toClosingStation(),
    containers: [toClosingContainer("round", { openingFull: 299, out: 20, in: 4000, closingFull: 4279 }), toClosingContainer("slim")],
  });
});

test("an open session counts movements until the day ends, and its cash is calculated", async () => {
  const { db, ids } = desk;
  const openedAt = "2026-03-10T15:30:00.000Z";
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, openedAt, openingCash: 70, expectedCash: 999 });
  await sendOut({ createdAt: "2026-03-10T15:59:59.999Z", qty: 1 });
  await sendOut({ createdAt: "2026-03-10T16:00:00.000Z", qty: 20 });
  await takeIn({ createdAt: "2026-03-10T15:59:59.999Z", qty: 300 });
  await takeIn({ createdAt: "2026-03-10T16:00:00.000Z", qty: 4000 });

  const report = await desk.readClosing({ date: DATE });

  const amounts = { openingCash: 70, expectedCash: 70, containersOut: 1, containersIn: 300 };

  expect(report).toEqual({
    date: DATE,
    sessions: [toClosingSession({ id: FIRST_ID, cashierId: ids.cora, cashierName: "Cora Reyes", openedAt, closedAt: null, ...amounts })],
    station: toClosingStation({ sessions: 1, openSessions: 1, ...amounts }),
    containers: [toClosingContainer("round", { out: 1, in: 300, closingFull: 299 }), toClosingContainer("slim")],
  });
});

test("a closed session shows its stored expected cash, zero included, and the calculated one when none is stored", async () => {
  const { db, ids } = desk;
  const times = { openedAt: "2026-03-10T01:00:00.000Z", closedAt: "2026-03-10T02:00:00.000Z" };
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, ...times, openingCash: 1, expectedCash: 500, countedCash: 600, variance: 7000 });
  await insertDrawerSession({ db, id: SECOND_ID, cashierId: ids.cora, ...times, openingCash: 20, expectedCash: 0, countedCash: 0, variance: 0 });
  await insertDrawerSession({ db, id: THIRD_ID, cashierId: ids.cora, ...times, openingCash: 300 });

  const report = await desk.readClosing({ date: DATE });

  const cora = { cashierId: ids.cora, cashierName: "Cora Reyes", ...times };

  expect(report).toEqual({
    date: DATE,
    sessions: [
      toClosingSession({ id: FIRST_ID, ...cora, openingCash: 1, expectedCash: 500, countedCash: 600, variance: 7000 }),
      toClosingSession({ id: SECOND_ID, ...cora, openingCash: 20, expectedCash: 0, countedCash: 0, variance: 0 }),
      toClosingSession({ id: THIRD_ID, ...cora, openingCash: 300, expectedCash: 300, countedCash: null, variance: null }),
    ],
    station: toClosingStation({ sessions: 3, openingCash: 321, expectedCash: 800, countedCash: 600, variance: 7000 }),
    containers: [toClosingContainer("round"), toClosingContainer("slim")],
  });
});

test("a session counts what its cashier moved from its opening to its closing, both moments included", async () => {
  const { db, ids } = desk;
  const first = { openedAt: "2026-03-10T01:00:00.000Z", closedAt: "2026-03-10T02:00:00.000Z" };
  const second = { openedAt: "2026-03-10T02:00:00.000Z", closedAt: "2026-03-10T03:00:00.000Z" };
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, ...first });
  await insertDrawerSession({ db, id: SECOND_ID, cashierId: ids.cora, ...second });

  const moments = [
    "2026-03-10T00:59:59.999Z",
    "2026-03-10T01:00:00.000Z",
    "2026-03-10T02:00:00.000Z",
    "2026-03-10T02:00:00.001Z",
    "2026-03-10T03:00:00.000Z",
    "2026-03-10T03:00:00.001Z",
  ];

  for (const [index, createdAt] of moments.entries()) {
    await sendOut({ createdAt, qty: 2 ** index });
    await takeIn({ createdAt, qty: 100 * 2 ** index });
  }

  const during = { db, containerType: "slim", isFull: true, createdAt: "2026-03-10T01:30:00.000Z", customerId: ids.customer } as const;
  await insertMovementRow({ ...during, createdBy: ids.cora, type: "filled", qty: 5, from: "station", to: "station" });
  await insertMovementRow({ ...during, createdBy: ids.cora, type: "to_customer", qty: 5, from: "rider", to: "customer", riderId: ids.cora });
  await insertMovementRow({ ...during, createdBy: ids.cora, type: "collected", qty: 5, from: "customer", to: "rider", riderId: ids.cora });
  await insertMovementRow({ ...during, createdBy: ids.ben, type: "to_rider", qty: 7, from: "station", to: "rider", riderId: ids.cora });
  await insertMovementRow({ ...during, createdBy: ids.ben, type: "returned", qty: 7, from: "rider", to: "station", riderId: ids.cora });

  const report = await desk.readClosing({ date: DATE });

  const cora = { cashierId: ids.cora, cashierName: "Cora Reyes" };

  expect(report).toEqual({
    date: DATE,
    sessions: [
      toClosingSession({ id: FIRST_ID, ...cora, ...first, containersOut: 6, containersIn: 600 }),
      toClosingSession({ id: SECOND_ID, ...cora, ...second, containersOut: 28, containersIn: 2800 }),
    ],
    station: toClosingStation({ sessions: 2, containersOut: 34, containersIn: 3400 }),
    containers: [
      toClosingContainer("round", { out: 63, in: 6300, closingFull: 6237 }),
      toClosingContainer("slim", { out: 7, in: 7, closingFull: 5, closingEmpty: -5 }),
    ],
  });
});

test("a session belongs to the day it opened, whatever the day its row was created", async () => {
  const { db, ids } = desk;
  const today = "2026-03-10T01:00:00.000Z";
  const tomorrow = "2026-03-11T01:00:00.000Z";
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, openedAt: today, createdAt: tomorrow, closedAt: tomorrow });
  await insertDrawerSession({ db, id: SECOND_ID, cashierId: ids.cora, openedAt: tomorrow, createdAt: today, closedAt: tomorrow });

  const report = await desk.readClosing({ date: DATE });

  expect(report).toMatchObject({ sessions: [{ id: FIRST_ID, openedAt: today }], station: { sessions: 1 } });
});

test("sessions come by their opening, and sessions opened at one moment by id", async () => {
  const { db, ids } = desk;
  const early = "2026-03-10T01:00:00.000Z";
  const late = "2026-03-10T02:00:00.000Z";
  await insertDrawerSession({ db, id: SECOND_ID, cashierId: ids.ben, openedAt: late, closedAt: late });
  await insertDrawerSession({ db, id: FIRST_ID, cashierId: ids.cora, openedAt: late, closedAt: late });
  await insertDrawerSession({ db, id: THIRD_ID, cashierId: ids.cora, openedAt: early, closedAt: late });

  const report = await desk.readClosing({ date: DATE });

  const cora = { cashierId: ids.cora, cashierName: "Cora Reyes" };

  expect(report).toMatchObject({
    sessions: [
      { id: THIRD_ID, ...cora, openedAt: early },
      { id: FIRST_ID, ...cora, openedAt: late },
      { id: SECOND_ID, cashierId: ids.ben, cashierName: "Ben Uy", openedAt: late },
    ],
  });
});
