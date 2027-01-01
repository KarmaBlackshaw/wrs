import type { TReceiptFilter, TReceiptReport } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { filterReceipts } from "./filterReceipts.ts";
import { readFilterTexts } from "./readFilterTexts.ts";
import { readReceiptGroups } from "./readReceiptGroups.ts";
import { readReceiptTotals } from "./readReceiptTotals.ts";
import { toReceipt } from "./toReceipt.ts";

const MAX_RECEIPTS = 200;

export const getReceiptReport = async ({ trx, now }: TCtx, { query }: { query: TReceiptFilter }): Promise<TReceiptReport> => {
  const matches = filterReceipts(trx, query);
  const rows = matches.orderBy("r.receipt_date").orderBy("r.created_at").orderBy("r.id");
  const { items, total: count } = await readPage(trx, { rows, pageSize: MAX_RECEIPTS });

  if (count > MAX_RECEIPTS) {
    throw new DomainError({
      statusCode: 422,
      code: "receipt.report_too_large",
      message: "Too many receipts for one report. Narrow the filters.",
      details: { count, max: MAX_RECEIPTS },
    });
  }

  const filters = await readFilterTexts(trx, query);
  const totals = await readReceiptTotals(trx, matches);
  const byCategory = await readReceiptGroups(trx, { matches, label: "categoryLabel", emptyLabel: "Uncategorized" });
  const byBusiness = await readReceiptGroups(trx, { matches, label: "businessName", emptyLabel: "Personal" });

  return { generatedAt: now.toISOString(), filters, totals: { count, ...totals }, byCategory, byBusiness, items: items.map(toReceipt) };
};
