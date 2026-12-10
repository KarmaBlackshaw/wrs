import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";

import type { TOption, TTone } from "@/types/ui";

export const PURCHASE_ORDER_STATUS_LABEL: Record<TPurchaseOrderStatus, string> = {
  draft: "Draft",
  ordered: "Ordered",
  partly_received: "Partly received",
  received: "Received",
  cancelled: "Cancelled",
};

export const PURCHASE_ORDER_STATUS_TONE: Record<TPurchaseOrderStatus, TTone> = {
  draft: "neutral",
  ordered: "info",
  partly_received: "warn",
  received: "ok",
  cancelled: "danger",
};

export const PURCHASE_ORDER_STATUS_OPTIONS: TOption<TPurchaseOrderStatus>[] = [
  { value: "draft", label: PURCHASE_ORDER_STATUS_LABEL.draft },
  { value: "ordered", label: PURCHASE_ORDER_STATUS_LABEL.ordered },
  { value: "partly_received", label: PURCHASE_ORDER_STATUS_LABEL.partly_received },
  { value: "received", label: PURCHASE_ORDER_STATUS_LABEL.received },
  { value: "cancelled", label: PURCHASE_ORDER_STATUS_LABEL.cancelled },
];
