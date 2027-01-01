import type { TExpenseListQuery } from "@wrs/contract/expense";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectExpenses } from "./selectExpenses.ts";
import { toExpense } from "./toExpense.ts";

export const listExpenses = async ({ trx }: TCtx, { query: { page, pageSize, month, categoryId } }: { query: TExpenseListQuery }) => {
  const matches = selectExpenses(trx).where((eb) =>
    eb.and([
      eb("x.deleted_at", "is", null),
      ...(month ? [eb(sql<string>`to_char(${eb.ref("x.date")}, 'YYYY-MM')`, "=", month)] : []),
      ...(categoryId ? [eb("x.category_id", "=", categoryId)] : []),
    ])
  );
  const rows = matches.orderBy("x.date", "desc").orderBy("x.created_at", "desc").orderBy("x.id", "desc");
  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  const totals = await trx
    .selectFrom(matches.as("filtered"))
    .select((eb) => eb.fn.coalesce(eb.fn.sum<number>("filtered.amount"), eb.lit(0)).as("amount"))
    .executeTakeFirstOrThrow();

  return { ...paging, items: items.map(toExpense), totals };
};
