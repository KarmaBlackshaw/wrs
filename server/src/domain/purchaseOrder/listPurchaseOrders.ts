import type { TPurchaseOrderListQuery } from "@wrs/contract/purchaseOrder";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { purchaseOrderNumber } from "./purchaseOrderNumber.ts";
import { selectPurchaseOrders } from "./selectPurchaseOrders.ts";
import { toPurchaseOrder } from "./toPurchaseOrder.ts";

export const listPurchaseOrders = async ({ trx }: TCtx, { query: { page, pageSize, status, supplierId, q } }: { query: TPurchaseOrderListQuery }) => {
  const found = selectPurchaseOrders(trx).where((eb) => matchesSearch(q, [sql<string>`${purchaseOrderNumber(eb.ref("po.number"))} || ' ' || s.name`]));
  const ofStatus = status === undefined ? found : found.where("po.status", "=", status);
  const matches = supplierId === undefined ? ofStatus : ofStatus.where("po.supplier_id", "=", supplierId);
  const rows = matches.orderBy("po.number", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toPurchaseOrder) };
};
