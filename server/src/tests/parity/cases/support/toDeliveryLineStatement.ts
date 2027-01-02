import { toDeliveryId } from "./toDeliveryId.ts";

type TDeliveryLineSetup = { delivery: number; productId: string; qty: number };

export const toDeliveryLineStatement = ({ delivery, productId, qty }: TDeliveryLineSetup) =>
  `insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
    values ('${toDeliveryId(delivery)}', '${productId}', ${qty}, 2500)`;
