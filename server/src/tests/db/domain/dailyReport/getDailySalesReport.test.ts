import { rpcContract } from "@wrs/contract/rpc/index";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportRows } from "../../support/clearReportRows.ts";
import { insertDrawerSession } from "../../support/insertDrawerSession.ts";
import { insertProduct } from "../../support/insertProduct.ts";
import { insertSessionSale } from "../../support/insertSessionSale.ts";
import { insertTrip } from "../../support/insertTrip.ts";
import { insertTripDelivery } from "../../support/insertTripDelivery.ts";
import { openReportDesk } from "../../support/openReportDesk.ts";
import { setActive } from "../../support/setActive.ts";
import { toReportId } from "../../support/toReportId.ts";

const DATE = "2026-03-10";
const AT = "2026-03-10T02:00:00.000Z";
const DAY_BEFORE = "2026-03-09T02:00:00.000Z";
const DAY_AFTER = "2026-03-11T02:00:00.000Z";

const WATER_ID = toReportId(101);
const SMALL_ID = toReportId(102);
const SOAP_ID = toReportId(103);
const CORA_DRAWER_ID = toReportId(201);
const BEN_DRAWER_ID = toReportId(202);
const RICO_TRIP_ID = toReportId(301);
const BEN_TRIP_ID = toReportId(302);

let desk: Awaited<ReturnType<typeof openReportDesk>>;

const toLine = (productId: string, qty: number, unitPrice: number) => ({ productId, qty, unitPrice });

const sell = (sale: Omit<Parameters<typeof insertSessionSale>[0], "db" | "createdAt"> & { createdAt?: string }) =>
  insertSessionSale({ db: desk.db, createdAt: AT, ...sale });

const deliver = (delivery: Omit<Parameters<typeof insertTripDelivery>[0], "db" | "customerId">) =>
  insertTripDelivery({ db: desk.db, customerId: desk.ids.customer, createdAt: AT, ...delivery });

const insertSoldDay = async () => {
  await sell({ sessionId: CORA_DRAWER_ID, paymentType: "cash", amount: 7_000_001, lines: [toLine(WATER_ID, 1, 10_000), toLine(SMALL_ID, 2, 1000)] });
  await sell({ sessionId: CORA_DRAWER_ID, paymentType: "e_wallet", amount: 7_000_002, lines: [toLine(WATER_ID, 4, 700)] });
  await sell({ sessionId: BEN_DRAWER_ID, paymentType: "credit", amount: 7_000_003, lines: [toLine(SOAP_ID, 8, 50)] });
  await sell({ sessionId: BEN_DRAWER_ID, paymentType: "cash", amount: 7_000_004, lines: [toLine(SOAP_ID, 256, 2)] });
  await sell({ sessionId: CORA_DRAWER_ID, paymentType: "e_wallet", amount: 7_000_005, lines: [toLine(SOAP_ID, 1024, 1)] });

  await deliver({ tripId: RICO_TRIP_ID, paymentType: "cash", amount: 7_000_006, lines: [toLine(WATER_ID, 16, 100)] });
  await deliver({ tripId: RICO_TRIP_ID, paymentType: "e_wallet", amount: 7_000_007, lines: [toLine(SMALL_ID, 32, 9)] });
  await deliver({ tripId: BEN_TRIP_ID, paymentType: "credit", amount: 7_000_008, lines: [toLine(SOAP_ID, 64, 3), toLine(WATER_ID, 128, 1)] });
  await deliver({ tripId: RICO_TRIP_ID, paymentType: "cash", amount: 7_000_009, lines: [toLine(SMALL_ID, 512, 7)] });
};

const toSoldDayReport = () => ({
  date: DATE,
  totals: { transactions: 9, units: 2047, amount: 22_528 },
  byChannel: [
    { channel: "walk_in", transactions: 5, units: 1295, amount: 16_736 },
    { channel: "delivery", transactions: 4, units: 752, amount: 5792 },
  ],
  byPayment: [
    { paymentType: "cash", transactions: 4, amount: 17_696 },
    { paymentType: "e_wallet", transactions: 3, amount: 4112 },
    { paymentType: "credit", transactions: 2, amount: 720 },
  ],
  byProduct: [
    {
      productId: WATER_ID,
      parentId: null,
      name: "Water",
      variationLabel: null,
      walkInQty: 5,
      deliveryQty: 144,
      qty: 149,
      walkInAmount: 12_800,
      deliveryAmount: 1728,
      amount: 14_528,
    },
    {
      productId: SMALL_ID,
      parentId: WATER_ID,
      name: "Water bottle",
      variationLabel: "Small",
      walkInQty: 2,
      deliveryQty: 544,
      qty: 546,
      walkInAmount: 2000,
      deliveryAmount: 3872,
      amount: 5872,
    },
    {
      productId: SOAP_ID,
      parentId: null,
      name: "Soap",
      variationLabel: null,
      walkInQty: 1288,
      deliveryQty: 64,
      qty: 1352,
      walkInAmount: 1936,
      deliveryAmount: 192,
      amount: 2128,
    },
  ],
  byCashier: [
    { employeeId: desk.ids.cora, name: "Cora Reyes", transactions: 3, units: 1031, amount: 15_824 },
    { employeeId: desk.ids.ben, name: "Ben Uy", transactions: 2, units: 264, amount: 912 },
  ],
  byRider: [
    { employeeId: desk.ids.rico, name: "Rico Santos", transactions: 3, units: 560, amount: 5472 },
    { employeeId: desk.ids.ben, name: "Ben Uy", transactions: 1, units: 192, amount: 320 },
  ],
});

beforeAll(async () => {
  desk = await openReportDesk();
  const { db } = desk;
  await insertProduct({ db, id: WATER_ID, name: "Water" });
  await insertProduct({ db, id: SMALL_ID, name: "Water bottle", variationOf: { parentId: WATER_ID, label: "Small" } });
  await insertProduct({ db, id: SOAP_ID, name: "Soap" });
});

beforeEach(async () => {
  const { db, ids } = desk;
  await clearReportRows(db);
  await insertDrawerSession({ db, id: CORA_DRAWER_ID, cashierId: ids.cora, openedAt: DAY_BEFORE });
  await insertDrawerSession({ db, id: BEN_DRAWER_ID, cashierId: ids.ben, openedAt: DAY_BEFORE });
  await insertTrip({ db, id: RICO_TRIP_ID, riderId: ids.rico, createdBy: ids.owner, receivedBy: ids.cora, loadedAt: DAY_BEFORE });
  await insertTrip({ db, id: BEN_TRIP_ID, riderId: ids.ben, createdBy: ids.owner, receivedBy: ids.cora, loadedAt: DAY_BEFORE });
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every number comes from the sale lines of both channels", async () => {
  await insertSoldDay();

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual(toSoldDayReport());
});

test("voided sales and voided deliveries do not count", async () => {
  await insertSoldDay();

  for (const paymentType of ["cash", "e_wallet", "credit"] as const) {
    await sell({ sessionId: CORA_DRAWER_ID, paymentType, amount: 1, voidedAt: AT, lines: [toLine(WATER_ID, 1, 9)] });
    await deliver({ tripId: RICO_TRIP_ID, paymentType, amount: 1, voidedAt: AT, lines: [toLine(WATER_ID, 1, 9)] });
  }

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual(toSoldDayReport());
});

test("sales and deliveries of other days do not count", async () => {
  await insertSoldDay();

  for (const createdAt of [DAY_BEFORE, DAY_AFTER]) {
    await sell({ sessionId: CORA_DRAWER_ID, amount: 1, createdAt, lines: [toLine(WATER_ID, 1, 9)] });
    await deliver({ tripId: RICO_TRIP_ID, amount: 1, createdAt, lines: [toLine(WATER_ID, 1, 9)] });
  }

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual(toSoldDayReport());
});

test("a sale without lines and a delivery without lines do not count", async () => {
  await insertSoldDay();
  await sell({ sessionId: CORA_DRAWER_ID, amount: 5000 });
  await deliver({ tripId: RICO_TRIP_ID, amount: 5000 });

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual(toSoldDayReport());
});

test("products and people who are no longer active still count", async () => {
  const { db, ids } = desk;
  await insertSoldDay();
  await db.updateTable("products").set({ active: false }).where("id", "in", [WATER_ID, SOAP_ID]).execute();
  await setActive({ db, employeeId: ids.ben, isActive: false });

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual(toSoldDayReport());
});

test("a line above the integer limit and sums above it keep their value", async () => {
  const { ids } = desk;

  for (const paymentType of ["cash", "e_wallet", "credit"] as const) {
    await sell({ sessionId: CORA_DRAWER_ID, paymentType, amount: 1, lines: [toLine(SOAP_ID, 1_500_000_000, 2)] });
    await deliver({ tripId: RICO_TRIP_ID, paymentType, amount: 1, lines: [toLine(SOAP_ID, 1_200_000_000, 3)] });
  }

  const report = await desk.readSales({ date: DATE });

  expect(report).toEqual({
    date: DATE,
    totals: { transactions: 6, units: 8_100_000_000, amount: 19_800_000_000 },
    byChannel: [
      { channel: "walk_in", transactions: 3, units: 4_500_000_000, amount: 9_000_000_000 },
      { channel: "delivery", transactions: 3, units: 3_600_000_000, amount: 10_800_000_000 },
    ],
    byPayment: [
      { paymentType: "cash", transactions: 2, amount: 6_600_000_000 },
      { paymentType: "e_wallet", transactions: 2, amount: 6_600_000_000 },
      { paymentType: "credit", transactions: 2, amount: 6_600_000_000 },
    ],
    byProduct: [
      {
        productId: SOAP_ID,
        parentId: null,
        name: "Soap",
        variationLabel: null,
        walkInQty: 4_500_000_000,
        deliveryQty: 3_600_000_000,
        qty: 8_100_000_000,
        walkInAmount: 9_000_000_000,
        deliveryAmount: 10_800_000_000,
        amount: 19_800_000_000,
      },
    ],
    byCashier: [{ employeeId: ids.cora, name: "Cora Reyes", transactions: 3, units: 4_500_000_000, amount: 9_000_000_000 }],
    byRider: [{ employeeId: ids.rico, name: "Rico Santos", transactions: 3, units: 3_600_000_000, amount: 10_800_000_000 }],
  });

  expect(rpcContract.get_daily_sales_report.result.parse(report)).toEqual(report);
});
