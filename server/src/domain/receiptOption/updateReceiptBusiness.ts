import type { TReceiptName } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { receiptBusinessNotFound } from "../../lib/errors/receiptBusinessNotFound.ts";
import { selectReceiptBusinesses } from "./selectReceiptBusinesses.ts";

export const updateReceiptBusiness = async ({ trx }: TCtx, { id, body: { name } }: { id: string | null; body: TReceiptName }) => {
  const updated = await trx.updateTable("receipt_businesses").set({ name }).where("id", "=", id).returning("id").executeTakeFirst();

  if (!updated) {
    throw receiptBusinessNotFound();
  }

  const business = await selectReceiptBusinesses(trx).where("b.id", "=", updated.id).executeTakeFirstOrThrow();

  return business;
};
