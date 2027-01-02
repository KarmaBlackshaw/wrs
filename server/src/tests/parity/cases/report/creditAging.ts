import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, RIDER_ID } from "../support/employeeIds.ts";
import { toCreditAdjustmentStatement } from "../support/toCreditAdjustmentStatement.ts";
import { toCustomerStatement, type TCustomerSetup } from "../support/toCustomerStatement.ts";
import { toDeliveryStatement } from "../support/toDeliveryStatement.ts";
import { toDrawerSessionStatement } from "../support/toDrawerSessionStatement.ts";
import { toPaymentStatement } from "../support/toPaymentStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toTripStatement } from "../support/toTripStatement.ts";
import { toWalkInSaleStatement } from "../support/toWalkInSaleStatement.ts";

const SLUG = "credit-aging";
const DATE = "2026-06-11";
const TIE_AT = "2026-05-02T04:00:00.000Z";
const AFTER = "2026-06-11T16:00:00.000Z";
const FIFO = 20;
const PAID = 21;

type TDebtor = TCustomerSetup & { debts: readonly [at: string, amount: number][] };

const DEBTORS: readonly TDebtor[] = [
  { n: 1, firstName: "Edge", lastName: "Zero", riderId: CASHIER_ID, debts: [["2026-06-11T15:59:59.999Z", 100]] },
  { n: 2, firstName: "Edge", lastName: "Six", debts: [["2026-06-04T16:00:00.000Z", 200]] },
  { n: 3, firstName: "Edge", lastName: "Seven", debts: [["2026-06-04T15:59:59.999Z", 300]] },
  { n: 4, firstName: "Edge", lastName: "Fourteen", debts: [["2026-05-27T16:00:00.000Z", 400]] },
  { n: 5, firstName: "Edge", lastName: "Fifteen", debts: [["2026-05-27T15:59:59.999Z", 500]] },
  { n: 6, firstName: "Edge", lastName: "Twentynine", debts: [["2026-05-12T16:00:00.000Z", 600]] },
  {
    n: 7,
    firstName: "Edge",
    lastName: "Thirty",
    debts: [
      ["2026-05-12T15:59:59.999Z", 2000000000],
      ["2026-05-12T15:59:59.999Z", 2000000000],
    ],
  },
  { n: 11, firstName: "Carl", lastName: "Zamora", debts: [[TIE_AT, 806]] },
  { n: 13, firstName: "Ana", lastName: "Zamora", debts: [[TIE_AT, 805]] },
  { n: 12, firstName: "Ana", lastName: "Zamora", debts: [[TIE_AT, 804]] },
  { n: 14, firstName: "Ana", lastName: "Ñunez", debts: [[TIE_AT, 803]] },
  { n: 15, firstName: "Ana", lastName: "Dea", debts: [[TIE_AT, 802]] },
  { n: 16, firstName: "Bea", lastName: "de Leon", riderId: RIDER_ID, debts: [[TIE_AT, 801]] },
];

const ADJUSTMENTS = [
  ...DEBTORS.flatMap(({ n, debts }) => debts.map(([at, amount]) => ({ customer: n, amount, at }))),
  { customer: FIFO, amount: -300, at: "2026-06-09T03:00:00.000Z" },
  { customer: FIFO, amount: 9000, at: AFTER },
  { customer: PAID, amount: 50, at: "2026-06-01T02:00:00.000Z" },
];

const SETUP = [
  ...DEBTORS.map(toCustomerStatement),
  toCustomerStatement({ n: FIFO, firstName: "Fi", lastName: "Fo" }),
  toCustomerStatement({ n: PAID, firstName: "Paid", lastName: "Off" }),
  ...ADJUSTMENTS.map((adjustment, index) => toCreditAdjustmentStatement({ n: index + 1, ...adjustment })),
  toTripStatement({ n: 1, loadedAt: "2026-05-01T01:00:00.000Z" }),
  toDrawerSessionStatement({ n: 1, closedAt: "2026-04-01T00:00:00Z" }),
  toDeliveryStatement({ n: 1, customer: FIFO, amount: 1000, at: "2026-05-01T02:00:00.000Z" }),
  toDeliveryStatement({ n: 2, customer: FIFO, amount: 5000, at: "2026-04-01T02:00:00.000Z", isVoided: true }),
  toDeliveryStatement({ n: 3, customer: FIFO, amount: 8000, at: "2026-04-04T02:00:00.000Z", type: "e_wallet" }),
  toWalkInSaleStatement({ n: 1, session: 1, customer: FIFO, amount: 2000, type: "credit", at: "2026-06-08T02:00:00.000Z" }),
  toWalkInSaleStatement({ n: 2, session: 1, customer: FIFO, amount: 6000, type: "credit", at: "2026-04-02T02:00:00.000Z", isVoided: true }),
  toWalkInSaleStatement({ n: 3, session: 1, customer: FIFO, amount: 7000, type: "cash", at: "2026-04-03T02:00:00.000Z" }),
  toPaymentStatement({ n: 1, customer: FIFO, amount: 1000, at: "2026-06-09T02:00:00.000Z" }),
  toPaymentStatement({ n: 2, customer: FIFO, amount: 900, at: "2026-06-09T05:00:00.000Z", isVoided: true }),
  toPaymentStatement({ n: 3, customer: FIFO, amount: 500, at: AFTER }),
  toPaymentStatement({ n: 4, customer: PAID, amount: 50, at: "2026-06-02T02:00:00.000Z" }),
];

export const creditAgingCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: DATE, to: DATE }, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2025-12-01", to: "2025-12-01" }, setup: SETUP }),
  toReportCase({
    name: "a debt later today than now",
    slug: SLUG,
    now: "2026-06-11T01:00:00.000Z",
    setup: [toCustomerStatement({ n: 1 }), toCreditAdjustmentStatement({ n: 1, customer: 1, amount: 200, at: "2026-06-11T10:00:00.000Z" })],
  }),
];
