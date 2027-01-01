import type { TWalkInSaleBody } from "@wrs/contract/sale";

type TSaleLine = TWalkInSaleBody["lines"][number];

export const toSaleLine = (productId: string, changes: Partial<Omit<TSaleLine, "productId">> = {}): TSaleLine => ({
  productId,
  qty: 1,
  borrowed: 0,
  returned: 0,
  ...changes,
});
