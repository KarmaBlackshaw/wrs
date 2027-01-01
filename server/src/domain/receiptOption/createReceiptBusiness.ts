import type { TReceiptName } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";

export const createReceiptBusiness = async ({ trx, now }: TCtx, { body: { name } }: { body: TReceiptName }) => {
  const created = await trx.insertInto("receipt_businesses").values({ name, created_at: now }).returning(["id", "name"]).executeTakeFirstOrThrow();

  return { ...created, receiptCount: 0 };
};
