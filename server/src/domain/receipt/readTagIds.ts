import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { referenceNotFound } from "../../lib/errors/referenceNotFound.ts";

export const readTagIds = async (trx: Transaction<TDatabase>, tagIds: readonly string[]) => {
  if (tagIds.length === 0) {
    return [];
  }

  const tags = await trx.selectFrom("receipt_tags").select("id").where("id", "in", tagIds).orderBy("id").execute();
  const sentIds = new Set(tagIds.map((id) => id.toLowerCase()));

  if (tags.length !== sentIds.size) {
    throw referenceNotFound({ message: "A selected tag was not found.", field: "tagIds" });
  }

  return tags.map(({ id }) => id);
};
