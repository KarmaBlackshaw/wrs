import type { TPaymentType, TSaleSource, TVoidStatus } from "../sale.ts";

export const PAYMENT_LABEL: Record<TPaymentType, string> = {
  cash: "Cash",
  e_wallet: "E-wallet",
  credit: "Credit",
};

export const SALE_SOURCE_LABEL: Record<TSaleSource, string> = {
  walk_in: "Walk-in",
  delivery: "Delivery",
};

export const SALE_STATUS_LABEL: Record<TVoidStatus, string> = {
  none: "Completed",
  pending: "Void pending",
  voided: "Voided",
};
