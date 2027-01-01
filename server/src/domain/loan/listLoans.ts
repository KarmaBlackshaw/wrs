import type { TLoanListQuery } from "@wrs/contract/loan";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectLoans } from "./selectLoans.ts";
import { toLoan } from "./toLoan.ts";

export const listLoans = async ({ trx }: TCtx, { query: { page, pageSize, status } }: { query: TLoanListQuery }) => {
  const loans = selectLoans(trx).orderBy("l.created_at", "desc").orderBy("l.id", "desc");
  const rows = status ? loans.where("l.status", "=", status) : loans;
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toLoan) };
};
