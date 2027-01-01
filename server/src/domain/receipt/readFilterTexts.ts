import type { TReceiptFilter } from "@wrs/contract/receipt";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

const UNKNOWN = "Unknown";

export const readFilterTexts = async (trx: Transaction<TDatabase>, { scope, businessId, categoryId, tagId, from, to, q }: TReceiptFilter) => {
  const texts: string[] = [];

  if (scope === "personal") {
    texts.push("Personal only");
  } else if (businessId) {
    const business = await trx.selectFrom("receipt_businesses").select("name").where("id", "=", businessId).executeTakeFirst();
    texts.push(`Business: ${business?.name ?? UNKNOWN}`);
  } else if (scope === "business") {
    texts.push("All businesses");
  }

  if (categoryId) {
    const category = await trx.selectFrom("receipt_categories").select("name").where("id", "=", categoryId).executeTakeFirst();
    texts.push(`Category: ${category?.name ?? UNKNOWN}`);
  }

  if (tagId) {
    const tag = await trx.selectFrom("receipt_tags").select("name").where("id", "=", tagId).executeTakeFirst();
    texts.push(`Tag: ${tag?.name ?? UNKNOWN}`);
  }

  if (from) {
    texts.push(`From ${from}`);
  }

  if (to) {
    texts.push(`Until ${to}`);
  }

  if (q) {
    texts.push(`Search: ${q}`);
  }

  return texts;
};
