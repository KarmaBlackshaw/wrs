import type { TStockStatus } from "@wrs/contract/consumable";
import { sql, type Expression } from "kysely";

export const stockStatus = (onHand: Expression<number>, reorderLevel: Expression<number>) =>
  sql<TStockStatus>`case when ${onHand} <= ${reorderLevel} then 'reorder' when ${onHand} <= ${reorderLevel} * 1.5 then 'soon' else 'ok' end`;
