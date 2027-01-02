type TDeliveryLineSetup = { delivery: number; productId: string; qty: number };

export const toDeliveryLineStatement = ({ delivery, productId, qty }: TDeliveryLineSetup) =>
  `insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
    values ('00000000-0000-4000-a720-${String(delivery).padStart(12, "0")}', '${productId}', ${qty}, 2500)`;
