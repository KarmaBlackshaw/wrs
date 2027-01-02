import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportData } from "../../support/clearReportData.ts";
import { insertCreditAdjustment } from "../../support/insertCreditAdjustment.ts";
import { insertCustomer } from "../../support/insertCustomer.ts";
import { insertDelivery } from "../../support/insertDelivery.ts";
import { insertPayment } from "../../support/insertPayment.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const COLUMNS = toExpectedColumns([
  ["customer", "Customer", "text"],
  ["rider", "Rider", "text"],
  ["bucket", "Bucket", "text"],
  ["balance", "Balance", "money"],
]);

const TIE_AT = "2026-05-02T04:00:00.000Z";
const FIFO_ID = toReportId(1020);
const PAID_ID = toReportId(1021);

type TDebtor = { slot: number; firstName: string; lastName: string; rider?: "cora" | "rico"; debts: readonly [at: string, amount: number][] };

const DEBTORS: readonly TDebtor[] = [
  { slot: 1001, firstName: "Edge", lastName: "Zero", rider: "cora", debts: [["2026-06-11T15:59:59.999Z", 100]] },
  { slot: 1002, firstName: "Edge", lastName: "Six", debts: [["2026-06-04T16:00:00.000Z", 200]] },
  { slot: 1003, firstName: "Edge", lastName: "Seven", debts: [["2026-06-04T15:59:59.999Z", 300]] },
  { slot: 1004, firstName: "Edge", lastName: "Fourteen", debts: [["2026-05-27T16:00:00.000Z", 400]] },
  { slot: 1005, firstName: "Edge", lastName: "Fifteen", debts: [["2026-05-27T15:59:59.999Z", 500]] },
  { slot: 1006, firstName: "Edge", lastName: "Twentynine", debts: [["2026-05-12T16:00:00.000Z", 600]] },
  {
    slot: 1007,
    firstName: "Edge",
    lastName: "Thirty",
    debts: [
      ["2026-05-12T15:59:59.999Z", 2000000000],
      ["2026-05-12T15:59:59.999Z", 2000000000],
    ],
  },
  {
    slot: 1008,
    firstName: "Two",
    lastName: "Debts",
    debts: [
      ["2026-05-30T04:00:00.000Z", 10],
      ["2026-06-10T04:00:00.000Z", 300],
    ],
  },
  { slot: 1011, firstName: "Carl", lastName: "Zamora", debts: [[TIE_AT, 806]] },
  { slot: 1013, firstName: "ana", lastName: "Zamora", debts: [[TIE_AT, 805]] },
  { slot: 1012, firstName: "ana", lastName: "Zamora", debts: [[TIE_AT, 804]] },
  { slot: 1014, firstName: "Ana", lastName: "Ñunez", debts: [[TIE_AT, 803]] },
  { slot: 1015, firstName: "Ana", lastName: "Dea", debts: [[TIE_AT, 802]] },
  { slot: 1016, firstName: "Bea", lastName: "de Leon", rider: "rico", debts: [[TIE_AT, 801]] },
];

let reports: TReports;

const adjust = (customerId: string, amount: number, createdAt: string) => insertCreditAdjustment({ db: reports.db, customerId, amount, createdAt });

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;

  for (const { slot, firstName, lastName, rider } of DEBTORS) {
    await insertCustomer({ db, id: toReportId(slot), firstName, lastName, riderId: rider && ids[rider] });
  }

  await insertCustomer({ db, id: FIFO_ID, firstName: "Fi", lastName: "Fo" });
  await insertCustomer({ db, id: PAID_ID, firstName: "Paid", lastName: "Off" });
});

beforeEach(async () => {
  await clearReportData(reports.db);
});

afterAll(async () => {
  await reports.db.destroy();
});

test("what each customer still owes at the end of the last day, by the age of the oldest unpaid debt", async () => {
  const { db, read } = reports;

  for (const { slot, debts } of DEBTORS) {
    for (const [at, amount] of debts) {
      await adjust(toReportId(slot), amount, at);
    }
  }

  await insertDelivery({ db, customerId: FIFO_ID, amount: 1000, createdAt: "2026-05-01T02:00:00.000Z" });
  await insertWalkInSale({ db, customerId: FIFO_ID, amount: 2000, createdAt: "2026-06-08T02:00:00.000Z" });
  await insertPayment({ db, customerId: FIFO_ID, amount: 1000, createdAt: "2026-06-09T02:00:00.000Z" });
  await adjust(FIFO_ID, -300, "2026-06-09T03:00:00.000Z");

  const voidedAt = "2026-06-09T04:00:00.000Z";
  await insertDelivery({ db, customerId: FIFO_ID, amount: 5000, createdAt: "2026-04-01T02:00:00.000Z", voidedAt });
  await insertWalkInSale({ db, customerId: FIFO_ID, amount: 6000, createdAt: "2026-04-02T02:00:00.000Z", voidedAt });
  await insertWalkInSale({ db, customerId: FIFO_ID, amount: 7000, createdAt: "2026-04-03T02:00:00.000Z", paymentType: "cash" });
  await insertDelivery({ db, customerId: FIFO_ID, amount: 8000, createdAt: "2026-04-04T02:00:00.000Z", paymentType: "e_wallet" });
  await insertPayment({ db, customerId: FIFO_ID, amount: 900, createdAt: "2026-06-09T05:00:00.000Z", voidedAt });
  await insertPayment({ db, customerId: FIFO_ID, amount: 500, createdAt: REPORT_EDGES.after });
  await adjust(FIFO_ID, 9000, REPORT_EDGES.after);
  await adjust(FIFO_ID, -100, REPORT_EDGES.after);
  await insertDelivery({ db, customerId: FIFO_ID, amount: 11000, createdAt: REPORT_EDGES.after });
  await insertWalkInSale({ db, customerId: FIFO_ID, amount: 12000, createdAt: REPORT_EDGES.after });

  await adjust(PAID_ID, 50, "2026-06-01T02:00:00.000Z");
  await insertPayment({ db, customerId: PAID_ID, amount: 50, createdAt: "2026-06-02T02:00:00.000Z" });

  const report = await read({ slug: "credit-aging", query: { from: REPORT_EDGES.to, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { customer: "Edge Six", rider: null, bucket: "Current", balance: 200 },
      { customer: "Fi Fo", rider: null, bucket: "Current", balance: 1700 },
      { customer: "Edge Zero", rider: "Cora Reyes", bucket: "Current", balance: 100 },
      { customer: "Edge Fourteen", rider: null, bucket: "7 days", balance: 400 },
      { customer: "Two Debts", rider: null, bucket: "7 days", balance: 310 },
      { customer: "Edge Seven", rider: null, bucket: "7 days", balance: 300 },
      { customer: "Edge Twentynine", rider: null, bucket: "15 days", balance: 600 },
      { customer: "Edge Fifteen", rider: null, bucket: "15 days", balance: 500 },
      { customer: "Bea de Leon", rider: "Rico Santos", bucket: "30+ days", balance: 801 },
      { customer: "Ana Dea", rider: null, bucket: "30+ days", balance: 802 },
      { customer: "Ana Ñunez", rider: null, bucket: "30+ days", balance: 803 },
      { customer: "ana Zamora", rider: null, bucket: "30+ days", balance: 804 },
      { customer: "ana Zamora", rider: null, bucket: "30+ days", balance: 805 },
      { customer: "Carl Zamora", rider: null, bucket: "30+ days", balance: 806 },
      { customer: "Edge Thirty", rider: null, bucket: "30+ days", balance: 4000000000 },
    ],
  });
});

test("a debt later today than now is counted when the range ends today", async () => {
  await adjust(toReportId(1002), 200, "2026-06-11T10:00:00.000Z");

  const report = await reports.read({ slug: "credit-aging", now: "2026-06-11T01:00:00.000Z" });

  expect(report).toEqual({ columns: COLUMNS, rows: [{ customer: "Edge Six", rider: null, bucket: "Current", balance: 200 }] });
});
