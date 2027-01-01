import type { TReceiptName } from "@wrs/contract/receipt";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";

export const createReceiptCategory = async ({ trx, now }: TCtx, { parentId, readBody }: { parentId?: string | null; readBody: () => TReceiptName }) => {
  if (parentId != null) {
    const parent = await trx.selectFrom("receipt_categories").select("id").where("id", "=", parentId).where("parent_id", "is", null).executeTakeFirst();

    if (!parent) {
      throw new DomainError({
        statusCode: 422,
        code: "reference.not_found",
        message: "The selected category can't have subcategories.",
        details: { field: "parentId" },
      });
    }
  }

  const { name } = readBody();

  const created = await trx
    .insertInto("receipt_categories")
    .values({ parent_id: parentId ?? null, name, created_at: now })
    .returning(["id", "parent_id as parentId", "name"])
    .executeTakeFirstOrThrow();

  return { ...created, receiptCount: 0 };
};
