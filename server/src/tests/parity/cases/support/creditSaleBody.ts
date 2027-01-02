import { toCustomerId } from "./toCustomerId.ts";
import { toStockProductId } from "./toStockProductId.ts";

export const CREDIT_SALE_BODY = {
  customerId: toCustomerId(1),
  lines: [{ productId: toStockProductId(3), qty: 1, borrowed: 0, returned: 0 }],
  paymentType: "credit",
};
