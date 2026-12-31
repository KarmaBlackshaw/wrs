import type { TPage } from "@wrs/contract/common";
import type { SelectQueryBuilder, Simplify, Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";

const DEFAULT_PAGE_SIZE = 25;

export const readPage = async <DB, TB extends keyof DB, O>(
  trx: Transaction<TDatabase>,
  { rows, page = 1, pageSize = DEFAULT_PAGE_SIZE }: { rows: SelectQueryBuilder<DB, TB, O>; page?: number; pageSize?: number }
) => {
  const { total } = await trx
    .selectFrom(rows.clearOrderBy().as("filtered"))
    .select((eb) => eb.fn.countAll<number>().as("total"))
    .executeTakeFirstOrThrow();

  const items = await rows
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .execute();

  return { items, total, page, pageSize } satisfies TPage<Simplify<O>>;
};
