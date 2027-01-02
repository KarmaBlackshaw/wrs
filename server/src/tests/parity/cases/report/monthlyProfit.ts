import type { TWrittenCase } from "../../types.ts";
import { SETUP_TIME } from "../support/setupTime.ts";
import { toCustomerStatement } from "../support/toCustomerStatement.ts";
import { toDeliveryId } from "../support/toDeliveryId.ts";
import { toDeliveryStatement } from "../support/toDeliveryStatement.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toExpenseCategoryStatement } from "../support/toExpenseCategoryStatement.ts";
import { toExpenseStatement } from "../support/toExpenseStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toTripStatement } from "../support/toTripStatement.ts";
import { toVoidStatement } from "../support/toVoidStatement.ts";
import { toWalkInSaleStatement } from "../support/toWalkInSaleStatement.ts";

const WALK_INS = [
  { n: 1, at: "2026-03-14T15:59:59.999Z", amount: 1 },
  { n: 2, at: "2026-03-14T16:00:00.000Z", amount: 101 },
  { n: 3, at: "2026-03-31T15:59:59.999Z", amount: 202 },
  { n: 4, at: "2026-05-31T15:59:59.999Z", amount: 2_000_000_000 },
  { n: 5, at: "2026-06-10T15:59:59.999Z", amount: 404 },
  { n: 6, at: "2026-06-03T04:00:00.000Z", amount: 1000, isVoided: true },
  { n: 7, at: "2026-06-10T16:00:00.000Z", amount: 5 },
];

const DELIVERIES = [
  { n: 1, at: "2026-04-30T16:00:00.000Z", amount: 2_000_000_000 },
  { n: 2, at: "2026-06-05T04:00:00.000Z", amount: 7 },
  { n: 3, at: "2026-06-04T04:00:00.000Z", amount: 2000, isVoided: true },
];

const EXPENSES = [
  { amount: 2, date: "2026-03-14" },
  { amount: 11, date: "2026-03-15" },
  { amount: 22, date: "2026-03-31" },
  { amount: 2, date: "2026-05-01" },
  { amount: 3, date: "2026-05-31" },
  { amount: 2_000_000_000, date: "2026-06-01" },
  { amount: 2_000_000_000, date: "2026-06-10" },
  { amount: 9, date: "2026-06-11" },
  { amount: 8, date: "2026-06-02", deletedAt: SETUP_TIME },
];

const ROWS = [
  toCustomerStatement({ n: 1 }),
  toDrawerSessionStatement({ n: 1, closedAt: SETUP_TIME }),
  toTripStatement({ n: 1, loadedAt: SETUP_TIME }),
  toExpenseCategoryStatement({ n: 1, name: "Parity supplies" }),
  ...WALK_INS.map((sale) => toWalkInSaleStatement({ ...sale, type: "cash", session: 1 })),
  ...DELIVERIES.map((delivery) => toDeliveryStatement({ ...delivery, customer: 1 })),
  toVoidStatement({ n: 1, refType: "delivery", refId: toDeliveryId(2), status: "pending" }),
  ...EXPENSES.map((expense, index) => toExpenseStatement({ n: index + 1, ...expense })),
];

export const monthlyProfitCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: "monthly-profit", query: { from: "2026-03-15", to: "2026-06-10" }, setup: ROWS }),
  toReportCase({ name: "the default range", slug: "monthly-profit", setup: ROWS }),
  toReportCase({ name: "months without rows over a year end", slug: "monthly-profit", query: { from: "2025-12-15", to: "2026-02-10" }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: "monthly-profit", query: { from: "2026-06-10", to: "2026-03-15" }, setup: ROWS }),
];
