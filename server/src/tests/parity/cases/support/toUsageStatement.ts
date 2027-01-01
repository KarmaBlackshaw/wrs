import { toConsumableId } from "./toConsumableId.ts";
import { toStockProductId } from "./toStockProductId.ts";

export const toUsageStatement = ({ product, consumable = 1, qty = 1 }: { product: number; consumable?: number; qty?: number }) =>
  `insert into public.product_usages (product_id, consumable_id, qty_per_unit)
    values ('${toStockProductId(product)}', '${toConsumableId(consumable)}', ${qty})`;
