import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertSessionSale } from "../../support/insertSessionSale.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { runRpcInZone } from "../../support/runRpcInZone.ts";
import { toClosingContainer } from "../../support/toClosingContainer.ts";
import { toClosingSession } from "../../support/toClosingSession.ts";
import { toClosingStation } from "../../support/toClosingStation.ts";
import { toReportId } from "../../support/toReportId.ts";

const PRODUCT_ID = toReportId(101);
const TRIP_ID = toReportId(301);
const SALES_DRAWER_ID = toReportId(200);

let desk: Awaited<ReturnType<typeof openReportDesk>>;

beforeAll(async () => {
  desk = await openReportDesk();
  await insertProduct({ db: desk.db, id: PRODUCT_ID, name: "Water" });
});

beforeEach(async () => {
  const { db, ids } = desk;
  const longAgo = "2026-01-10T02:00:00.000Z";
  await clearReportRows(db);
  await insertDrawerSession({ db, id: SALES_DRAWER_ID, cashierId: ids.cora, openedAt: longAgo, closedAt: longAgo });
  await insertTrip({ db, id: TRIP_ID, riderId: ids.rico, loadedAt: longAgo });
});

afterAll(async () => {
  await desk.db.destroy();
});

const toSalesReport = ({ date, walkIn, delivery }: { date: string; walkIn: number; delivery: number }) => ({
  date,
  totals: { transactions: 4, units: 4, amount: walkIn + delivery },
  byChannel: [
    { channel: "walk_in", transactions: 2, units: 2, amount: walkIn },
    { channel: "delivery", transactions: 2, units: 2, amount: delivery },
  ],
  byPayment: [
    { paymentType: "cash", transactions: 2, amount: walkIn },
    { paymentType: "e_wallet", transactions: 0, amount: 0 },
    { paymentType: "credit", transactions: 2, amount: delivery },
  ],
  byProduct: [
    {
      productId: PRODUCT_ID,
      parentId: null,
      name: "Water",
      variationLabel: null,
      walkInQty: 2,
      deliveryQty: 2,
      qty: 4,
      walkInAmount: walkIn,
      deliveryAmount: delivery,
      amount: walkIn + delivery,
    },
  ],
  byCashier: [{ employeeId: desk.ids.cora, name: "Cora Reyes", transactions: 2, units: 2, amount: walkIn }],
  byRider: [{ employeeId: desk.ids.rico, name: "Rico Santos", transactions: 2, units: 2, amount: delivery }],
});

const sellAt = async ({ createdAt, walkIn, delivery }: { createdAt: string; walkIn: number; delivery: number }) => {
  const { db, ids } = desk;
  const toLines = (unitPrice: number) => [{ productId: PRODUCT_ID, qty: 1, unitPrice }];
  await insertSessionSale({ db, sessionId: SALES_DRAWER_ID, amount: walkIn, createdAt, lines: toLines(walkIn) });
  await insertTripDelivery({ db, tripId: TRIP_ID, customerId: ids.customer, amount: delivery, createdAt, lines: toLines(delivery) });
};

const closeAt = async ({ createdAt, amount, drawerId }: { createdAt: string; amount: number; drawerId: string }) => {
  const { db, ids } = desk;
  const customerId = ids.customer;
  await insertDrawerSession({ db, id: drawerId, cashierId: ids.cora, openedAt: createdAt, closedAt: createdAt, openingCash: amount });
  await insertTripDelivery({ db, tripId: TRIP_ID, customerId, amount: 2 * amount, paymentType: "cash", createdAt });
  await insertPayment({ db, customerId, amount: 3 * amount, method: "cash", createdAt });

  await insertMovementRow({
    db,
    createdBy: ids.ben,
    type: "purchased",
    containerType: "round",
    qty: 4 * amount,
    isFull: true,
    from: "external",
    to: "station",
    createdAt,
  });
};

describe("a day runs from 00:00:00.000 to 23:59:59.999 in Manila", () => {
  const LAST_OF_BEFORE = "2026-03-09T15:59:59.999Z";
  const FIRST = "2026-03-09T16:00:00.000Z";
  const LAST = "2026-03-10T15:59:59.999Z";
  const FIRST_OF_AFTER = "2026-03-10T16:00:00.000Z";

  test("for sales and deliveries", async () => {
    await sellAt({ createdAt: LAST_OF_BEFORE, walkIn: 1, delivery: 5 });
    await sellAt({ createdAt: FIRST, walkIn: 20, delivery: 60 });
    await sellAt({ createdAt: LAST, walkIn: 300, delivery: 700 });
    await sellAt({ createdAt: FIRST_OF_AFTER, walkIn: 4000, delivery: 8000 });

    const report = await desk.readSales({ date: "2026-03-10" });

    expect(report).toEqual(toSalesReport({ date: "2026-03-10", walkIn: 320, delivery: 760 }));
  });

  test("for sessions, deliveries, owner payments and containers", async () => {
    await closeAt({ createdAt: LAST_OF_BEFORE, amount: 1, drawerId: toReportId(201) });
    await closeAt({ createdAt: FIRST, amount: 20, drawerId: toReportId(202) });
    await closeAt({ createdAt: LAST, amount: 300, drawerId: toReportId(203) });
    await closeAt({ createdAt: FIRST_OF_AFTER, amount: 4000, drawerId: toReportId(204) });

    const report = await desk.readClosing({ date: "2026-03-10" });

    const cora = { cashierId: desk.ids.cora, cashierName: "Cora Reyes" };

    expect(report).toEqual({
      date: "2026-03-10",
      sessions: [
        toClosingSession({ id: toReportId(202), ...cora, openedAt: FIRST, closedAt: FIRST, openingCash: 20, expectedCash: 20 }),
        toClosingSession({ id: toReportId(203), ...cora, openedAt: LAST, closedAt: LAST, openingCash: 300, expectedCash: 300 }),
      ],
      station: toClosingStation({
        sessions: 2,
        openingCash: 320,
        expectedCash: 320,
        deliverySales: { count: 2, cash: 640, eWallet: 0, credit: 0, total: 640 },
        ownerCollections: { count: 2, cash: 960, eWallet: 0, total: 960 },
      }),
      containers: [toClosingContainer("round", { openingFull: 4, in: 1280, closingFull: 1284 }), toClosingContainer("slim")],
    });
  });

  test("but owner expenses go by their date, whenever they were entered", async () => {
    const { db, ids } = desk;

    const expenses = [
      { date: "2026-03-09", createdAt: FIRST, amount: 1 },
      { date: "2026-03-10", createdAt: LAST_OF_BEFORE, amount: 20 },
      { date: "2026-03-10", createdAt: FIRST_OF_AFTER, amount: 300 },
      { date: "2026-03-11", createdAt: LAST, amount: 4000 },
    ];

    for (const expense of expenses) {
      await insertExpense({ db, id: randomUUID(), categoryId: ids.category, paidBy: ids.owner, ...expense });
    }

    const report = await desk.readClosing({ date: "2026-03-10" });

    expect(report).toEqual({
      date: "2026-03-10",
      sessions: [],
      station: toClosingStation({ ownerExpenses: 320 }),
      containers: [toClosingContainer("round"), toClosingContainer("slim")],
    });
  });
});

describe.each(["UTC", "America/New_York", "Asia/Manila"])("with the connection in %s", (zone) => {
  const DATE = "2026-03-08";
  const FIRST = "2026-03-07T16:00:00.000Z";
  const LAST = "2026-03-08T15:59:59.999Z";

  const readInZone = (fn: "get_daily_sales_report" | "get_daily_closing_report") =>
    runRpcInZone({ db: desk.db, fn, rawArgs: { query: { date: DATE } }, actorId: desk.ids.owner, zone });

  test("the sales report of a day New York changes its clocks has all 24 hours", async () => {
    await sellAt({ createdAt: FIRST, walkIn: 20, delivery: 60 });
    await sellAt({ createdAt: LAST, walkIn: 300, delivery: 700 });
    await sellAt({ createdAt: "2026-03-08T16:00:00.000Z", walkIn: 4000, delivery: 8000 });

    const report = await readInZone("get_daily_sales_report");

    expect(report).toEqual(toSalesReport({ date: DATE, walkIn: 320, delivery: 760 }));
  });

  test("the closing report of a day New York changes its clocks has all 24 hours", async () => {
    const { db, ids } = desk;
    const openId = toReportId(205);
    await closeAt({ createdAt: "2026-03-07T15:59:59.999Z", amount: 1, drawerId: toReportId(201) });
    await closeAt({ createdAt: FIRST, amount: 20, drawerId: toReportId(202) });
    await closeAt({ createdAt: LAST, amount: 300, drawerId: toReportId(203) });
    await closeAt({ createdAt: "2026-03-08T16:00:00.000Z", amount: 4000, drawerId: toReportId(204) });
    await insertDrawerSession({ db, id: openId, cashierId: ids.ben, openedAt: LAST });
    await insertExpense({ db, id: randomUUID(), categoryId: ids.category, paidBy: ids.owner, amount: 7, date: DATE });

    const report = await readInZone("get_daily_closing_report");

    const cora = { cashierId: ids.cora, cashierName: "Cora Reyes" };
    const ben = { cashierId: ids.ben, cashierName: "Ben Uy" };

    expect(report).toEqual({
      date: DATE,
      sessions: [
        toClosingSession({ id: toReportId(202), ...cora, openedAt: FIRST, closedAt: FIRST, openingCash: 20, expectedCash: 20 }),
        toClosingSession({ id: toReportId(203), ...cora, openedAt: LAST, closedAt: LAST, openingCash: 300, expectedCash: 300 }),
        toClosingSession({ id: openId, ...ben, openedAt: LAST, closedAt: null, containersIn: 1200 }),
      ],
      station: toClosingStation({
        sessions: 3,
        openSessions: 1,
        openingCash: 320,
        expectedCash: 320,
        deliverySales: { count: 2, cash: 640, eWallet: 0, credit: 0, total: 640 },
        ownerCollections: { count: 2, cash: 960, eWallet: 0, total: 960 },
        ownerExpenses: 7,
        containersIn: 1200,
      }),
      containers: [toClosingContainer("round", { openingFull: 4, in: 1280, closingFull: 1284 }), toClosingContainer("slim")],
    });
  });
});
