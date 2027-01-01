import { SETUP_TIME } from "./setupTime.ts";
import { toConsumableId } from "./toConsumableId.ts";
import { toPurchaseLineId } from "./toPurchaseLineId.ts";
import { toPurchaseOrderId } from "./toPurchaseOrderId.ts";
import { toStockProductId } from "./toStockProductId.ts";

type TPurchaseLineSetup = {
  n: number;
  order?: number;
  position?: number;
  product?: number;
  consumable?: number;
  qty?: number;
  unitCost?: number;
};

export const toPurchaseLineStatement = ({ n, order = 1, position = n, product, consumable, qty = 1, unitCost = 100 }: TPurchaseLineSetup) => {
  const productValue = product === undefined ? "null" : `'${toStockProductId(product)}'`;
  const consumableValue = consumable === undefined ? "null" : `'${toConsumableId(consumable)}'`;

  return `insert into public.purchase_order_lines (id, created_at, updated_at, purchase_order_id, position, product_id, consumable_id, qty, unit_cost)
    values ('${toPurchaseLineId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${toPurchaseOrderId(order)}', ${position}, ${productValue}, ${consumableValue},
      ${qty}, ${unitCost})`;
};
