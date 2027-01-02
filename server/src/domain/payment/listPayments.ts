import type { TPaymentListQuery } from "@wrs/contract/payment";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectPayments } from "./selectPayments.ts";

export const listPayments = async ({ trx }: TCtx, { query: { page, pageSize, customerId } }: { query: TPaymentListQuery }) => {
  const rows = selectPayments(trx)
    .where((eb) => eb.and(customerId ? [eb("p.customer_id", "=", customerId)] : []))
    .orderBy("p.created_at", "desc")
    .orderBy("p.id", "desc");

  const payments = await readPage(trx, { rows, page, pageSize });

  return payments;
};
