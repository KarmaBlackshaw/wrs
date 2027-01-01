import type { TPurchaseOrderStatus } from "@wrs/contract/purchaseOrder";
import { DomainError } from "./domainError.ts";

export const purchaseOrderInvalidStatus = ({ message, status }: { message: string; status: TPurchaseOrderStatus }) =>
  new DomainError({ statusCode: 409, code: "purchase_order.invalid_status", message, details: { status } });
