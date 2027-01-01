import type { TSupplierListQuery } from "@wrs/contract/supplier";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { matchesSearch } from "../../lib/lists/matchesSearch.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectSuppliers } from "./selectSuppliers.ts";
import { toSupplier } from "./toSupplier.ts";

export const listSuppliers = async ({ trx }: TCtx, { query: { page, pageSize, includeInactive, q } }: { query: TSupplierListQuery }) => {
  const found = selectSuppliers(trx).where(matchesSearch(q, [sql<string>`s.name || ' ' || coalesce(s.contact_name, '')`]));
  const matches = includeInactive === "yes" ? found : found.where("s.active", "=", true);
  const rows = matches.orderBy(sql`lower(s.name)`, (order) => order.collate("und-x-icu")).orderBy("s.id");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toSupplier) };
};
