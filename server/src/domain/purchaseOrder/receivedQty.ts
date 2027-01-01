import { expressionBuilder, type Expression } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

export const receivedQty = (lineId: Expression<string>) =>
  expressionBuilder<TDatabase, never>()
    .selectFrom("purchase_receipt_lines as received_line")
    .select((eb) => eb.fn.coalesce(eb.fn.sum<number>("received_line.qty"), eb.lit(0)).as("qty"))
    .where("received_line.purchase_order_line_id", "=", lineId);
