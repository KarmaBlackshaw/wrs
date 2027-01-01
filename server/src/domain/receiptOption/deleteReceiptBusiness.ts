import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { receiptBusinessNotFound } from "../../lib/errors/receiptBusinessNotFound.ts";

export const deleteReceiptBusiness = async ({ trx }: TCtx, { id }: { id: string | null }) => {
  const business = await trx.selectFrom("receipt_businesses").select("id").where("id", "=", id).executeTakeFirst();

  if (!business) {
    throw receiptBusinessNotFound();
  }

  const receipt = await trx.selectFrom("receipts").select("id").where("business_id", "=", business.id).limit(1).executeTakeFirst();

  if (receipt) {
    throw new DomainError({ statusCode: 409, code: "receipt.business_in_use", message: "This business still has receipts." });
  }

  await trx.deleteFrom("receipt_businesses").where("id", "=", business.id).execute();

  return null;
};
