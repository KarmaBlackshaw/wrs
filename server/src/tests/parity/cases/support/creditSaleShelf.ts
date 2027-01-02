import { SETUP_TIME } from "./setupTime.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toStockProductId } from "./toStockProductId.ts";
import { toStockProductStatement } from "./toStockProductStatement.ts";

export const CREDIT_SALE_SHELF = [
  `update public.customers set credit_enabled = true, credit_limit = 500 where id = '${toCustomerId(1)}'`,
  toStockProductStatement({ n: 3, name: "ice" }),
  `insert into public.prices (product_id, amount, effective_from) values ('${toStockProductId(3)}', 500, '${SETUP_TIME}')`,
];
