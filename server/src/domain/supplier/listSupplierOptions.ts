import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";

export const listSupplierOptions = async ({ trx }: TCtx) => {
  const options = await trx
    .selectFrom("suppliers as s")
    .select(["s.id", "s.name"])
    .where("s.active", "=", true)
    .orderBy(sql`lower(s.name)`, (order) => order.collate("und-x-icu"))
    .orderBy("s.id")
    .execute();

  return options;
};
