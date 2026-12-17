import type { TLedgerKind } from "../receivable.ts";

export const LEDGER_KIND_LABEL: Record<TLedgerKind, string> = {
  charge: "Charge",
  payment: "Payment",
  adjustment: "Adjustment",
};
