import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { dailyReportRpc } from "../../src/rpc/dailyReport.ts";

const ID = "00000000-0000-4000-8000-000000000001";
const AT = "2026-03-10T01:00:00.000Z";
const DATE = "2026-03-10";
const OVER_INT = 2_147_483_648;

const toFields = (schema: z.ZodType, raw: unknown) => schema.safeParse(raw).error?.issues.map(({ path }) => path.join("."));

const toSales = (amount: number, count: number) => {
  const figures = { transactions: count, units: count, amount };
  const employee = { employeeId: ID, name: "Ana Cruz", ...figures };
  const quantities = { walkInQty: count, deliveryQty: count, qty: count };

  return {
    date: DATE,
    totals: figures,
    byChannel: [{ channel: "walk_in", ...figures }],
    byPayment: [{ paymentType: "cash", transactions: count, amount }],
    byProduct: [{ productId: ID, parentId: null, name: "Water", variationLabel: null, ...quantities, walkInAmount: amount, deliveryAmount: amount, amount }],
    byCashier: [employee],
    byRider: [employee],
  };
};

const toClosing = ({ amount = 0, count = 0, holding = 0, stored = 0 }: { amount?: number; count?: number; holding?: number; stored?: number }) => {
  const sales = { count, cash: amount, eWallet: amount, credit: amount, total: amount };
  const collections = { count, cash: amount, eWallet: amount, total: amount };

  const sums = {
    cashWalkIns: amount,
    cashDeposits: amount,
    cashPayments: amount,
    riderRemittances: amount,
    drawerExpenses: amount,
    depositRefunds: amount,
    voidRefunds: amount,
    expectedCash: amount,
    containersOut: count,
    containersIn: count,
    walkInSales: sales,
    collections,
  };

  return {
    date: DATE,
    sessions: [
      {
        id: ID,
        cashierId: ID,
        cashierName: "Ana Cruz",
        openedAt: AT,
        closedAt: null,
        openingCash: stored,
        countedCash: stored,
        variance: stored,
        ...sums,
      },
    ],
    station: {
      sessions: count,
      openSessions: count,
      openingCash: amount,
      countedCash: amount,
      variance: amount,
      deliverySales: sales,
      ownerCollections: collections,
      ownerExpenses: amount,
      ...sums,
    },
    containers: [{ containerType: "round", openingFull: holding, openingEmpty: holding, out: count, in: count, closingFull: holding, closingEmpty: holding }],
  };
};

const sales = dailyReportRpc.get_daily_sales_report.result;
const closing = dailyReportRpc.get_daily_closing_report.result;

describe("daily sales report", () => {
  it("accepts every sum above the integer limit", () => {
    expect(toFields(sales, toSales(OVER_INT, 1))).toBeUndefined();
  });

  it("accepts every sum below zero", () => {
    expect(toFields(sales, toSales(-1, 1))).toBeUndefined();
  });

  it("refuses every count below zero", () => {
    expect(toFields(sales, toSales(0, -1))).toEqual([
      "totals.transactions",
      "totals.units",
      "byChannel.0.transactions",
      "byChannel.0.units",
      "byPayment.0.transactions",
      "byProduct.0.walkInQty",
      "byProduct.0.deliveryQty",
      "byProduct.0.qty",
      "byCashier.0.transactions",
      "byCashier.0.units",
      "byRider.0.transactions",
      "byRider.0.units",
    ]);
  });
});

describe("daily closing report", () => {
  it("accepts every sum above the integer limit", () => {
    expect(toFields(closing, toClosing({ amount: OVER_INT }))).toBeUndefined();
  });

  it("accepts every sum below zero", () => {
    expect(toFields(closing, toClosing({ amount: -1 }))).toBeUndefined();
  });

  it("refuses a stored amount above the integer limit", () => {
    expect(toFields(closing, toClosing({ stored: OVER_INT }))?.toSorted()).toEqual(["sessions.0.countedCash", "sessions.0.openingCash", "sessions.0.variance"]);
  });

  it("accepts holdings below zero", () => {
    expect(toFields(closing, toClosing({ holding: -1 }))).toBeUndefined();
  });

  it("refuses every count below zero", () => {
    expect(toFields(closing, toClosing({ count: -1 }))?.toSorted()).toEqual([
      "containers.0.in",
      "containers.0.out",
      "sessions.0.collections.count",
      "sessions.0.containersIn",
      "sessions.0.containersOut",
      "sessions.0.walkInSales.count",
      "station.collections.count",
      "station.containersIn",
      "station.containersOut",
      "station.deliverySales.count",
      "station.openSessions",
      "station.ownerCollections.count",
      "station.sessions",
      "station.walkInSales.count",
    ]);
  });
});

describe.each(["get_daily_sales_report", "get_daily_closing_report"] as const)("the query of %s", (fn) => {
  const { args } = dailyReportRpc[fn];

  it.each([
    { name: "no query", raw: {} },
    { name: "a null query", raw: { query: null } },
    { name: "a text as query", raw: { query: DATE } },
    { name: "a list as query", raw: { query: [DATE] } },
    { name: "an empty query", raw: { query: {} } },
    { name: "a null date", raw: { query: { date: null } } },
    { name: "an empty date", raw: { query: { date: "" } } },
  ])("reads $name as no date", ({ raw }) => {
    expect(args.parse(raw)).toEqual({ query: {} });
  });

  it("keeps a real date", () => {
    expect(args.parse({ query: { date: "2024-02-29" } })).toEqual({ query: { date: "2024-02-29" } });
  });

  it.each(["2026-02-30", "10/03/2026", " ", "0000-01-01", 20260310, "2026-3-10", "2026-03-10T00:00:00Z"])("refuses the date %j", (date) => {
    expect(toFields(args, { query: { date } })).toEqual(["query.date"]);
  });
});
