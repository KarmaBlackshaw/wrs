import { afterAll, beforeAll, expect, test } from "vitest";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { insertVoid } from "../../support/insertVoid.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const TRIP_ID = toReportId(901);
const LAST_DELIVERY_ID = toReportId(902);
const VOIDED_WALK_IN_ID = toReportId(903);
const PENDING_DELIVERY_ID = toReportId(904);
const REJECTED_WALK_IN_ID = toReportId(905);
const APPROVED_DELIVERY_ID = toReportId(906);
const PENDING_WALK_IN_ID = toReportId(907);

const REJECTED_AT = "2026-06-10T03:00:00.000Z";
const APPROVED_AT = "2026-06-10T02:00:00.000Z";
const PENDING_AT = "2026-06-10T01:00:00.000Z";

const COLUMNS = toExpectedColumns([
  ["date", "Date", "datetime"],
  ["type", "Type", "text"],
  ["customer", "Customer", "text"],
  ["amount", "Amount", "money"],
  ["payment", "Payment", "text"],
  ["status", "Status", "text"],
]);

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
  const { db, ids } = desk;
  const { first, noon, last, before, after } = REPORT_EDGES;

  await insertTrip({ db, id: TRIP_ID, riderId: ids.rico });

  const deliver = (delivery: Omit<Parameters<typeof insertTripDelivery>[0], "db" | "tripId" | "customerId">) =>
    insertTripDelivery({ db, tripId: TRIP_ID, customerId: ids.customer, ...delivery });

  await insertWalkInSale({ db, amount: 101, createdAt: first, paymentType: "cash" });
  await deliver({ id: LAST_DELIVERY_ID, amount: 202, createdAt: last, paymentType: "e_wallet" });
  await insertWalkInSale({ db, id: VOIDED_WALK_IN_ID, customerId: ids.customer, amount: 303, createdAt: noon, voidedAt: noon });
  await insertVoid({ db, refType: "walk_in_sale", refId: VOIDED_WALK_IN_ID, status: "pending" });
  await deliver({ id: PENDING_DELIVERY_ID, amount: 404, createdAt: noon });
  await insertVoid({ db, refType: "delivery", refId: PENDING_DELIVERY_ID, status: "pending" });
  await insertWalkInSale({ db, id: REJECTED_WALK_IN_ID, amount: 2_147_483_647, createdAt: REJECTED_AT, paymentType: "cash" });
  await insertVoid({ db, refType: "walk_in_sale", refId: REJECTED_WALK_IN_ID, status: "rejected" });
  await deliver({ id: APPROVED_DELIVERY_ID, amount: 606, createdAt: APPROVED_AT, paymentType: "cash" });
  await insertVoid({ db, refType: "delivery", refId: APPROVED_DELIVERY_ID, status: "approved" });
  await insertVoid({ db, refType: "walk_in_sale", refId: APPROVED_DELIVERY_ID, status: "pending" });
  await insertWalkInSale({ db, id: PENDING_WALK_IN_ID, amount: 909, createdAt: PENDING_AT, paymentType: "e_wallet" });
  await insertVoid({ db, refType: "walk_in_sale", refId: PENDING_WALK_IN_ID, status: "pending" });
  await insertWalkInSale({ db, amount: 707, createdAt: before });
  await deliver({ amount: 808, createdAt: after });
});

afterAll(async () => {
  await desk.db.destroy();
});

test("lists the walk-in sales and deliveries of the Manila days, newest first, with their void status", async () => {
  const report = await desk.read({ slug: "sales", query: { from: REPORT_EDGES.from, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { date: REPORT_EDGES.last, type: "Delivery", customer: "Ana Cruz", amount: 202, payment: "E-wallet", status: "Completed" },
      { date: REPORT_EDGES.noon, type: "Delivery", customer: "Ana Cruz", amount: 404, payment: "Credit", status: "Void pending" },
      { date: REPORT_EDGES.noon, type: "Walk-in", customer: "Ana Cruz", amount: 303, payment: "Credit", status: "Voided" },
      { date: REJECTED_AT, type: "Walk-in", customer: "Walk-in customer", amount: 2_147_483_647, payment: "Cash", status: "Completed" },
      { date: APPROVED_AT, type: "Delivery", customer: "Ana Cruz", amount: 606, payment: "Cash", status: "Completed" },
      { date: PENDING_AT, type: "Walk-in", customer: "Walk-in customer", amount: 909, payment: "E-wallet", status: "Void pending" },
      { date: REPORT_EDGES.first, type: "Walk-in", customer: "Walk-in customer", amount: 101, payment: "Cash", status: "Completed" },
    ],
  });
});
