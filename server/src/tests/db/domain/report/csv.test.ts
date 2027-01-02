import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { clearReportData } from "../../support/clearReportData.ts";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertExpense } from "../../support/insertExpense.ts";
import { insertExpenseCategory } from "../../support/insertExpenseCategory.ts";
import { insertMovementRow } from "../../support/insertMovementRow.ts";
import { insertStockEntry } from "../../support/insertStockEntry.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { insertWalkInSale } from "../../support/insertWalkInSale.ts";
import { insertWaterReading } from "../../support/insertWaterReading.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toReportId } from "../../support/toReportId.ts";

const { from, to, first, noon } = REPORT_EDGES;

const HEADERS = [
  { slug: "rider-reconciliation", header: "Date,Rider,Status,Loaded,Delivered,Returned full,Returned empty,Expected cash,Cash remitted,Cash variance" },
  { slug: "shortages", header: "Date,Employee,Source,Cash,Containers,Status" },
  { slug: "cashier-variance", header: "Opened,Cashier,Opening,Expected,Counted,Variance" },
  { slug: "sales", header: "Date,Type,Customer,Amount,Payment,Status" },
  { slug: "credit-aging", header: "Customer,Rider,Bucket,Balance" },
  { slug: "containers-held", header: "Location,Type,Full,Empty,Total" },
  { slug: "container-count-variance", header: "Date,Type,Counted full,Expected full,Variance full,Counted empty,Expected empty,Variance empty" },
  { slug: "stock-reorder", header: "Item,On hand,Reorder level,Status" },
  { slug: "maintenance-due", header: "Item,Last replaced,Liters since,Days since,Status" },
  { slug: "water-quality", header: "Date,TDS,pH,Out of range,Logged by" },
  { slug: "expenses", header: "Date,Category,Amount,Paid by,Source,Note" },
  { slug: "payroll-summary", header: "Period,Employee,Base,Incentive,Deductions,Net" },
  { slug: "loan-balances", header: "Employee,Type,Principal,Status,Balance" },
  { slug: "monthly-profit", header: "Month,Sales,Expenses,Profit", range: { from: to, to: from } },
];

const NOTES = [
  { note: "=1+1", cell: "'=1+1" },
  { note: "+63", cell: "'+63" },
  { note: "-5 off", cell: "'-5 off" },
  { note: "@x", cell: "'@x" },
  { note: "\tx", cell: "'\tx" },
  { note: "\rx", cell: `"'\rx"` },
  { note: 'say "hi"', cell: '"say ""hi"""' },
  { note: "a,b", cell: '"a,b"' },
  { note: "l1\nl2", cell: '"l1\nl2"' },
  { note: '=A,"B"', cell: `"'=A,""B"""` },
  { note: " =x", cell: " =x" },
  { note: "a=b", cell: "a=b" },
  { note: "Niño ✓", cell: "Niño ✓" },
  { note: undefined, cell: "" },
];

let reports: TReports;

const readText = (slug: string, range = { from, to }) => reports.readCsv({ slug, query: range });

beforeAll(async () => {
  reports = await openReports();
});

beforeEach(async () => {
  await clearReportData(reports.db);
});

afterAll(async () => {
  await reports.db.destroy();
});

test.each(HEADERS)("$slug without rows is the header line", async ({ slug, header, range }) => {
  const text = await readText(slug, range);

  expect(text).toBe(`${header}\r\n`);
});

test("writes quotes, formula guards, letters outside English and empty cells", async () => {
  const { db } = reports;
  const categoryId = toReportId(40);
  const paidBy = toReportId(41);
  await insertExpenseCategory({ db, id: categoryId, name: "Ice, salt" });
  await insertEmployee({ db, id: paidBy, roleId: BUILTIN_ROLE_IDS.cashier, firstName: "José", lastName: "Peña" });

  for (const [index, { note }] of NOTES.entries()) {
    const createdAt = new Date(Date.parse("2026-06-01T00:00:00Z") - index * 1000).toISOString();
    await insertExpense({ db, id: toReportId(601 + index), categoryId, paidBy, amount: 5, date: from, createdAt, note });
  }

  const text = await readText("expenses");

  const lines = NOTES.map(({ cell }) => `2026-06-10,"Ice, salt",0.05,José Peña,Owner,${cell}\r\n`);

  expect(text).toBe(["Date,Category,Amount,Paid by,Source,Note\r\n", ...lines].join(""));
});

test("writes a time in Manila without seconds", async () => {
  await insertWalkInSale({ db: reports.db, amount: 101, createdAt: first, paymentType: "cash" });

  const text = await readText("sales");

  expect(text).toBe("Date,Type,Customer,Amount,Payment,Status\r\n2026-06-10 00:00,Walk-in,Walk-in customer,1.01,Cash,Completed\r\n");
});

test("leaves the counted and variance cells of an open drawer empty", async () => {
  const { db, ids } = reports;
  await insertDrawerSession({ db, id: toReportId(801), cashierId: ids.cora, openedAt: noon, openingCash: 1000 });

  const text = await readText("cashier-variance");

  expect(text).toBe("Opened,Cashier,Opening,Expected,Counted,Variance\r\n2026-06-10 12:00,Cora Reyes,10.00,10.00,,\r\n");
});

test("writes money below zero without an apostrophe and sums above the integer limit", async () => {
  const { db, ids } = reports;
  await insertWalkInSale({ db, amount: 411, createdAt: noon });

  for (const [index, date] of ["2026-06-01", from].entries()) {
    await insertExpense({ db, id: toReportId(701 + index), categoryId: ids.category, paidBy: ids.cora, amount: 2_000_000_000, date });
  }

  const text = await readText("monthly-profit", { from: "2026-05-01", to: from });

  expect(text).toBe("Month,Sales,Expenses,Profit\r\n2026-05,0.00,0.00,0.00\r\n2026-06,4.11,40000000.00,-39999995.89\r\n");
});

test("writes a cash variance of a few centavos below zero", async () => {
  const { db, ids } = reports;
  const tripId = await insertTrip({ db, riderId: ids.rico, status: "reconciled", loadedAt: noon, cashRemitted: 100 });
  await insertTripDelivery({ db, tripId, customerId: ids.customer, amount: 105, paymentType: "cash", createdAt: noon });

  const text = await readText("rider-reconciliation");

  expect(text).toBe(
    "Date,Rider,Status,Loaded,Delivered,Returned full,Returned empty,Expected cash,Cash remitted,Cash variance\r\n2026-06-10,Rico Santos,Reconciled,0,0,0,0,1.05,1.00,-0.05\r\n"
  );
});

test("writes decimal quantities and a stock below zero as plain numbers", async () => {
  const { db, ids } = reports;

  const items = [
    { id: toReportId(1101), name: "Neg", unit: "pc", reorderLevel: 2.5, qty: -3, createdAt: "2026-01-01T00:00:00Z" },
    { id: toReportId(1102), name: "Labels", unit: "roll", reorderLevel: 20, qty: 20.001, createdAt: "2026-01-02T00:00:00Z" },
  ];

  for (const { id, qty, createdAt, ...item } of items) {
    await insertConsumable({ db, id, createdAt, ...item });
    await insertStockEntry({ db, consumableId: id, qty, createdAt, createdBy: ids.owner });
  }

  const text = await readText("stock-reorder");

  expect(text).toBe("Item,On hand,Reorder level,Status\r\nNeg (pc),-3,2.5,Reorder now\r\nLabels (roll),20.001,20,Reorder soon\r\n");
});

test("writes a station count below zero without an apostrophe", async () => {
  const { db, ids } = reports;
  const move = { db, createdBy: ids.owner, type: "to_customer", containerType: "round", isFull: true, from: "station", to: "customer" } as const;
  await insertMovementRow({ ...move, qty: 9, customerId: ids.customer });

  const text = await readText("containers-held");

  expect(text).toBe("Location,Type,Full,Empty,Total\r\nAna Cruz,Round,,,9\r\nStation,Round,-9,0,-9\r\n");
});

test("leaves the pH cell of a reading without one empty", async () => {
  const { db, ids } = reports;
  await db.deleteFrom("settings").where("key", "=", "water.tdsRangePpm").execute();
  await insertWaterReading({ db, id: toReportId(901), at: noon, tds: 120, loggedBy: ids.rico });

  const text = await readText("water-quality");

  expect(text).toBe("Date,TDS,pH,Out of range,Logged by\r\n2026-06-10 12:00,120,,No,Rico Santos\r\n");
});
