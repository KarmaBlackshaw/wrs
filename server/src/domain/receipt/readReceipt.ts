import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { receiptNotFound } from "../../lib/errors/receiptNotFound.ts";
import { selectReceipts } from "./selectReceipts.ts";
import { toReceipt } from "./toReceipt.ts";

export const readReceipt = async (trx: Transaction<TDatabase>, id: string | null) => {
  const receipt = await selectReceipts(trx).where("r.id", "=", id).executeTakeFirst();

  if (!receipt) {
    throw receiptNotFound();
  }

  return toReceipt(receipt);
};
