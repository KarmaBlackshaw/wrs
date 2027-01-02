import { toDeliveryId } from "./toDeliveryId.ts";
import { toStockProductId } from "./toStockProductId.ts";

type TDeliveryLineSetup = { delivery: number; product: number; qty: number; empties?: number; unitPrice?: number };

export const toDeliveryLineStatement = ({ delivery, product, qty, empties = 0, unitPrice = 100 }: TDeliveryLineSetup) =>
  `insert into public.delivery_lines (delivery_id, product_id, qty, unit_price, empties_collected)
    values ('${toDeliveryId(delivery)}', '${toStockProductId(product)}', ${qty}, ${unitPrice}, ${empties})`;
