import type { TDepositListQuery } from "@wrs/contract/deposit";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectDeposits } from "./selectDeposits.ts";

export const listDeposits = async ({ trx }: TCtx, { query: { page, pageSize, customerId } }: { query: TDepositListQuery }) => {
  const rows = selectDeposits(trx)
    .where((eb) => eb.and(customerId ? [eb("d.customer_id", "=", customerId)] : []))
    .orderBy("d.created_at", "desc")
    .orderBy("d.id", "desc");

  const deposits = await readPage(trx, { rows, page, pageSize });

  return deposits;
};
