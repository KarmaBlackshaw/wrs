import type { TReceiptFilter } from "@wrs/contract/receipt";
import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { selectReceipts } from "./selectReceipts.ts";

export type TReceiptRows = ReturnType<typeof filterReceipts>;

export const filterReceipts = (trx: Transaction<TDatabase>, { q, scope, businessId, categoryId, tagId, from, to }: TReceiptFilter) =>
  selectReceipts(trx).where((eb) =>
    eb.and([
      matchesSearch(q, [sql<string>`r.merchant || ' ' || coalesce(r.note, '') || ' ' || coalesce(b.name, '')`]),
      ...(scope === "personal" ? [eb("r.business_id", "is", null)] : []),
      ...(scope === "business" ? [eb("r.business_id", "is not", null)] : []),
      ...(businessId ? [eb("r.business_id", "=", businessId)] : []),
      ...(from ? [eb("r.receipt_date", ">=", from)] : []),
      ...(to ? [eb("r.receipt_date", "<=", to)] : []),
      ...(categoryId ? [eb.or([eb("r.category_id", "=", categoryId), eb("c.parent_id", "=", categoryId)])] : []),
      ...(tagId
        ? [eb.exists(eb.selectFrom("receipt_tag_links as l").select("l.tag_id").whereRef("l.receipt_id", "=", "r.id").where("l.tag_id", "=", tagId))]
        : []),
    ])
  );
