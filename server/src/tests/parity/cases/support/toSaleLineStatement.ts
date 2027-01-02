import { toSaleId } from "./toSaleId.ts";

type TSaleLineSetup = { sale: number; productId: string; qty: number };

export const toSaleLineStatement = ({ sale, productId, qty }: TSaleLineSetup) =>
  `insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
    values ('${toSaleId(sale)}', '${productId}', ${qty}, 2500)`;
