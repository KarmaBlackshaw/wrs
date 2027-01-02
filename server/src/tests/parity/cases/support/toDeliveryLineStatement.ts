import { toDeliveryId } from "./toDeliveryId.ts";

type TDeliveryLineSetup = { delivery: number; productId: string; qty: number; unitPrice?: number; empties?: number };

export const toDeliveryLineStatement = ({ delivery, productId, qty, unitPrice = 2500, empties = 0 }: TDeliveryLineSetup) =>
  `insert into public.delivery_lines (delivery_id, product_id, qty, unit_price, empties_collected)
    values ('${toDeliveryId(delivery)}', '${productId}', ${qty}, ${unitPrice}, ${empties})`;
