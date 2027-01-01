export const toPurchaseOrderId = (n: number) => `00000000-0000-4000-ac00-${String(n).padStart(12, "0")}`;
