import type { TReceiptListQuery } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { filterReceipts } from "./filterReceipts.ts";
import { readReceiptTotals } from "./readReceiptTotals.ts";
import { toReceipt } from "./toReceipt.ts";

export const listReceipts = async ({ trx }: TCtx, { query: { page, pageSize, ...filter } }: { query: TReceiptListQuery }) => {
  const matches = filterReceipts(trx, filter);
  const rows = matches.orderBy("r.receipt_date", "desc").orderBy("r.created_at", "desc").orderBy("r.id", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });
  const totals = await readReceiptTotals(trx, matches);

  return { ...paging, items: items.map(toReceipt), totals };
};
