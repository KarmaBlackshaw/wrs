import { toAdjustmentStatement } from "./toAdjustmentStatement.ts";
import { toDeliveryStatement } from "./toDeliveryStatement.ts";
import { toPaymentStatement } from "./toPaymentStatement.ts";
import { toSaleStatement } from "./toSaleStatement.ts";

const toTime = (day: number) => `2026-06-${String(day).padStart(2, "0")}T02:00:00.000Z`;

export const EVERY_MONEY_SOURCE = [
  toDeliveryStatement({ n: 1, customer: 1, at: toTime(1), amount: 1000 }),
  toDeliveryStatement({ n: 2, customer: 1, at: toTime(2), amount: 2500 }),
  toDeliveryStatement({ n: 3, customer: 1, at: toTime(3), amount: 111, type: "cash" }),
  toDeliveryStatement({ n: 4, customer: 1, at: toTime(3), amount: 222, type: "e_wallet" }),
  toDeliveryStatement({ n: 5, customer: 1, at: toTime(4), amount: 333, isVoided: true }),
  toDeliveryStatement({ n: 6, customer: 2, at: toTime(4), amount: 5000 }),
  toSaleStatement({ n: 1, at: toTime(5), amount: 500 }),
  toSaleStatement({ n: 2, at: toTime(6), amount: 70 }),
  toSaleStatement({ n: 3, at: toTime(6), amount: 444, type: "cash" }),
  toSaleStatement({ n: 4, at: toTime(6), amount: 555, type: "e_wallet" }),
  toSaleStatement({ n: 5, at: toTime(6), amount: 666, isVoided: true }),
  toSaleStatement({ n: 6, customer: null, at: toTime(6), amount: 888 }),
  toSaleStatement({ n: 7, customer: 2, at: toTime(6), amount: 600 }),
  toAdjustmentStatement({ n: 1, at: toTime(7), amount: 300, reason: "Lost slip" }),
  toAdjustmentStatement({ n: 2, at: toTime(8), amount: 40 }),
  toAdjustmentStatement({ n: 3, at: toTime(9), amount: -200, reason: "Goodwill" }),
  toAdjustmentStatement({ n: 4, at: toTime(9), amount: -15 }),
  toAdjustmentStatement({ n: 5, customer: 2, at: toTime(9), amount: 80 }),
  toPaymentStatement({ n: 1, at: toTime(10), amount: 400, source: "drawer" }),
  toPaymentStatement({ n: 2, at: toTime(11), amount: 150, method: "e_wallet", source: "trip" }),
  toPaymentStatement({ n: 3, at: toTime(12), amount: 999, isVoided: true }),
  toPaymentStatement({ n: 4, customer: 2, at: toTime(12), amount: 90 }),
];
