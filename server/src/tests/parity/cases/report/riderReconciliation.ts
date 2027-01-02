import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import type { TWrittenCase } from "../../types.ts";
import { RIDER_ID, SECOND_RIDER_ID } from "../support/employeeIds.ts";
import { toDeliveryLineStatement } from "../support/toDeliveryLineStatement.ts";
import { toDeliveryStatement } from "../support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "../support/toDepositEntryStatement.ts";
import { toDrawerSessionId } from "../support/toDrawerSessionId.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toStockProductId } from "../support/toStockProductId.ts";
import { toTripId } from "../support/toTripId.ts";
import { toTripPaymentStatement } from "../support/toTripPaymentStatement.ts";
import { toTripStatements } from "../support/toTripStatements.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

const toLine = ({ delivery, qty, product = 1 }: { delivery: number; qty: number; product?: number }) =>
  toDeliveryLineStatement({ delivery, qty, productId: toStockProductId(product) });

const MONEY = { customer: 1, trip: 1, at: noon } as const;
const DEPOSIT = { tripId: toTripId(1) };

const ROWS = [
  toDrawerSessionStatement({ n: 1, closedAt: noon }),
  ...toTripStatements({
    n: 1,
    riderId: RIDER_ID,
    loadedAt: first,
    status: "reconciled",
    cashRemitted: 12000,
    lines: [
      { product: 1, loaded: 101, returnedFull: 3, returnedEmpty: 7 },
      { product: 2, loaded: 200, returnedFull: 5, returnedEmpty: 11 },
    ],
  }),
  toDeliveryStatement({ ...MONEY, n: 1, amount: 10000, type: "cash" }),
  toLine({ delivery: 1, qty: 13 }),
  toLine({ delivery: 1, qty: 17, product: 2 }),
  toDeliveryStatement({ ...MONEY, n: 2, amount: 20000, type: "e_wallet" }),
  toLine({ delivery: 2, qty: 19 }),
  toDeliveryStatement({ ...MONEY, n: 3, amount: 30000, type: "credit" }),
  toLine({ delivery: 3, qty: 23 }),
  toDeliveryStatement({ ...MONEY, n: 4, amount: 40000, type: "cash", isVoided: true }),
  toLine({ delivery: 4, qty: 29 }),
  toDepositEntryStatement({ ...DEPOSIT, n: 1, amount: 1100, method: "cash" }),
  toDepositEntryStatement({ ...DEPOSIT, n: 2, amount: 1200, method: "e_wallet" }),
  toDepositEntryStatement({ ...DEPOSIT, n: 3, amount: 300, kind: "refunded", method: "cash" }),
  toDepositEntryStatement({ ...DEPOSIT, n: 4, amount: 400, kind: "refunded", method: "cash", drawerSessionId: toDrawerSessionId(1) }),
  toDepositEntryStatement({ ...DEPOSIT, n: 5, amount: 500, kind: "refunded", method: "e_wallet" }),
  toTripPaymentStatement({ n: 1, amount: 2000 }),
  toTripPaymentStatement({ n: 2, amount: 2100, method: "e_wallet" }),
  toTripPaymentStatement({ n: 3, amount: 2200, isVoided: true }),
  ...toTripStatements({ n: 2, riderId: RIDER_ID, loadedAt: last, status: "open" }),
  ...toTripStatements({
    n: 3,
    riderId: SECOND_RIDER_ID,
    loadedAt: noon,
    status: "returned",
    cashRemitted: 2_000_000_000,
    lines: [
      { product: 1, loaded: 2_000_000_000, returnedFull: 1 },
      { product: 2, loaded: 2_000_000_000, returnedFull: 1 },
    ],
  }),
  toDeliveryStatement({ customer: 1, at: noon, trip: 3, n: 5, amount: 2_000_000_000, type: "cash" }),
  toDeliveryStatement({ customer: 1, at: noon, trip: 3, n: 6, amount: 2_000_000_001, type: "cash" }),
  ...toTripStatements({ n: 4, riderId: RIDER_ID, loadedAt: noon, status: "returning" }),
  ...toTripStatements({ n: 5, loadedAt: before, status: "reconciled", lines: [{ product: 1, loaded: 9 }] }),
  ...toTripStatements({ n: 6, loadedAt: after, status: "reconciled", lines: [{ product: 1, loaded: 9 }] }),
];

const SLUG = "rider-reconciliation";

export const riderReconciliationCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from, to }, setup: [] }),
];
