import type { TWriteCapture } from "../../support/writes.ts";

const VILLARUEL = "00000000-0000-4000-8000-000300000002";
const MISSING_CUSTOMER = "00000000-0000-4000-8000-00000000dead";
const PAYMENT_ID = "00000000-0000-4000-8000-00e2e0000101";
const ADJUSTMENT_ID = "00000000-0000-4000-8000-00e2e0000102";

export const WRITES: TWriteCapture[] = [
  {
    fixture: "receivables/ledger-not-found",
    user: "owner",
    fn: "get_customer_ledger",
    args: { id: MISSING_CUSTOMER, query: { page: 1 } },
  },
  {
    fixture: "receivables/statement-range-too-long",
    user: "owner",
    fn: "get_customer_statement",
    args: { id: VILLARUEL, query: { from: "2025-01-01", to: "2026-12-11" } },
  },
  {
    fixture: "receivables/record-payment",
    user: "owner",
    fn: "record_receivable_payment",
    args: { body: { id: PAYMENT_ID, customerId: VILLARUEL, amount: 10000, method: "cash" } },
  },
  {
    fixture: "receivables/record-payment-e-wallet",
    user: "owner",
    fn: "record_receivable_payment",
    args: { body: { id: PAYMENT_ID, customerId: VILLARUEL, amount: 5000, method: "e_wallet" } },
  },
  {
    fixture: "receivables/record-payment-over-balance",
    user: "owner",
    fn: "record_receivable_payment",
    args: { body: { id: PAYMENT_ID, customerId: VILLARUEL, amount: 28001, method: "cash" } },
  },
  {
    fixture: "receivables/adjust-decrease",
    user: "owner",
    fn: "create_credit_adjustment",
    args: { body: { id: ADJUSTMENT_ID, customerId: VILLARUEL, amount: -5000, reason: "[TEST] e2e write-off" } },
  },
  {
    fixture: "receivables/adjust-increase",
    user: "owner",
    fn: "create_credit_adjustment",
    args: { body: { id: ADJUSTMENT_ID, customerId: VILLARUEL, amount: 5000, reason: "[TEST] e2e correction" } },
  },
  {
    fixture: "receivables/adjust-over-balance",
    user: "owner",
    fn: "create_credit_adjustment",
    args: { body: { id: ADJUSTMENT_ID, customerId: VILLARUEL, amount: -28001, reason: "[TEST] e2e write-off" } },
  },
];
