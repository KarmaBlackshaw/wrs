import type { TContainerCountListQuery } from "@wrs/contract/container";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectCounts } from "./selectCounts.ts";

export const listCounts = async ({ trx }: TCtx, { query: { page, pageSize, from, to } }: { query: TContainerCountListQuery }) => {
  const rows = selectCounts(trx)
    .where((eb) => eb.and([...(from ? [eb("k.date", ">=", from)] : []), ...(to ? [eb("k.date", "<=", to)] : [])]))
    .orderBy("k.date", "desc")
    .orderBy("k.container_type")
    .orderBy("k.id");

  const counts = await readPage(trx, { rows, page, pageSize });

  return counts;
};
