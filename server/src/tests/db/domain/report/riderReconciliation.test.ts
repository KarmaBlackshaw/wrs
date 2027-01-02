import { afterAll, beforeAll, expect, test } from "vitest";
import { insertDepositEntry } from "../../support/insertDepositEntry.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every trip loaded in the range shows its cargo, deliveries and cash, newest load first and then by id", async () => {
  const { db, ids } = desk;
  const tripId = toReportId(601);
  const sessionId = toReportId(605);
  const firstProduct = toReportId(610);
  const secondProduct = toReportId(611);
  const oneLine = (qty: number) => [{ productId: firstProduct, qty, unitPrice: 1 }];
  const money = { db, customerId: ids.customer, tripId };

  await insertProduct({ db, id: firstProduct, name: "First water" });
  await insertProduct({ db, id: secondProduct, name: "Second water" });
  await insertDrawerSession({ db, id: sessionId, cashierId: ids.cora, closedAt: "2026-01-01T01:00:00Z" });

  await insertTrip({
    db,
    id: tripId,
    riderId: ids.rico,
    createdBy: ids.cora,
    status: "reconciled",
    loadedAt: first,
    createdAt: "2026-06-01T04:00:00.000Z",
    cashRemitted: 12000,
    lines: [
      { productId: firstProduct, loaded: 101, returnedFull: 3, returnedEmpty: 7 },
      { productId: secondProduct, loaded: 200, returnedFull: 5, returnedEmpty: 11 },
    ],
  });

  await insertTripDelivery({
    db,
    tripId,
    customerId: ids.customer,
    amount: 10000,
    paymentType: "cash",
    lines: [
      { productId: firstProduct, qty: 13, unitPrice: 1 },
      { productId: secondProduct, qty: 17, unitPrice: 1 },
    ],
  });

  await insertTripDelivery({ db, tripId, customerId: ids.customer, amount: 20000, paymentType: "e_wallet", lines: oneLine(19) });
  await insertTripDelivery({ db, tripId, customerId: ids.customer, amount: 30000, paymentType: "credit", lines: oneLine(23) });
  await insertTripDelivery({ db, tripId, customerId: ids.customer, amount: 40000, paymentType: "cash", voidedAt: noon, lines: oneLine(29) });

  await insertDepositEntry({ ...money, amount: 1100, method: "cash" });
  await insertDepositEntry({ ...money, amount: 1200, method: "e_wallet" });
  await insertDepositEntry({ ...money, amount: 300, kind: "refunded", method: "cash" });
  await insertDepositEntry({ ...money, amount: 400, kind: "refunded", method: "cash", drawerSessionId: sessionId });
  await insertDepositEntry({ ...money, amount: 500, kind: "refunded", method: "e_wallet" });
  await insertPayment({ ...money, amount: 2000, method: "cash", createdAt: noon, source: "trip" });
  await insertPayment({ ...money, amount: 2100, method: "e_wallet", createdAt: noon, source: "trip" });
  await insertPayment({ ...money, amount: 2200, method: "cash", createdAt: noon, source: "trip", voidedAt: noon });

  await insertTrip({ db, id: toReportId(602), riderId: ids.rico, status: "open", loadedAt: last });

  const largeTripId = toReportId(603);

  await insertTrip({
    db,
    id: largeTripId,
    riderId: ids.ben,
    status: "returned",
    loadedAt: noon,
    cashRemitted: 2_000_000_000,
    lines: [
      { productId: firstProduct, loaded: 2_000_000_000, returnedFull: 1 },
      { productId: secondProduct, loaded: 2_000_000_000, returnedFull: 1 },
    ],
  });

  for (const amount of [2_000_000_000, 2_000_000_001]) {
    await insertTripDelivery({ db, tripId: largeTripId, customerId: ids.customer, amount, paymentType: "cash" });
  }

  await insertTrip({ db, id: toReportId(604), riderId: ids.rico, status: "returning", loadedAt: noon });

  for (const loadedAt of [before, after]) {
    await insertTrip({ db, riderId: ids.rico, status: "reconciled", loadedAt, createdAt: noon, lines: [{ productId: firstProduct, loaded: 9 }] });
  }

  const report = await desk.read({ slug: "rider-reconciliation", query: { from, to } });

  const idle = { loaded: 0, delivered: 0, returnedFull: 0, returnedEmpty: 0, expectedCash: 0, cashRemitted: null, cashVariance: null };

  expect(report).toEqual({
    columns: toExpectedColumns([
      ["date", "Date", "date"],
      ["rider", "Rider", "text"],
      ["status", "Status", "text"],
      ["loaded", "Loaded", "number"],
      ["delivered", "Delivered", "number"],
      ["returnedFull", "Returned full", "number"],
      ["returnedEmpty", "Returned empty", "number"],
      ["expectedCash", "Expected cash", "money"],
      ["cashRemitted", "Cash remitted", "money"],
      ["cashVariance", "Cash variance", "money"],
    ]),
    rows: [
      { date: "2026-06-11", rider: "Rico Santos", status: "Open", ...idle },
      { date: "2026-06-10", rider: "Rico Santos", status: "Returning", ...idle },
      {
        date: "2026-06-10",
        rider: "Ben Uy",
        status: "Returned",
        loaded: 4_000_000_000,
        delivered: 0,
        returnedFull: 2,
        returnedEmpty: 0,
        expectedCash: 4_000_000_001,
        cashRemitted: 2_000_000_000,
        cashVariance: -2_000_000_001,
      },
      {
        date: "2026-06-10",
        rider: "Rico Santos",
        status: "Reconciled",
        loaded: 301,
        delivered: 72,
        returnedFull: 8,
        returnedEmpty: 18,
        expectedCash: 12800,
        cashRemitted: 12000,
        cashVariance: -800,
      },
    ],
  });
});
