import type { TLedgerPage, TLedgerQuery } from "@wrs/contract/receivable";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { customerNotFound } from "../../lib/errors/customerNotFound.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { receivableEntries } from "./receivableEntries.ts";
import { selectReceivables } from "./selectReceivables.ts";
import { toReceivable } from "./toReceivable.ts";

export const getCustomerLedger = async (ctx: TCtx, { id, query: { page, pageSize } }: { id: string | null; query: TLedgerQuery }): Promise<TLedgerPage> => {
  const summary = await selectReceivables(ctx).where("v.id", "=", id).executeTakeFirst();

  if (!summary) {
    throw customerNotFound();
  }

  const rows = ctx.trx
    .selectFrom(receivableEntries({ customerId: summary.customerId }).as("e"))
    .select(["e.id", "e.refType", "e.kind", "e.occurredAt", "e.description", "e.charge", "e.credit", "e.openAmount", "e.balance"])
    .orderBy("e.position", "desc");

  const entries = await readPage(ctx.trx, { rows, page, pageSize });

  return { ...entries, summary: toReceivable(summary) };
};
