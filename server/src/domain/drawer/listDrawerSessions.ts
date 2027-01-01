import type { TDrawerSessionListQuery } from "@wrs/contract/drawer";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectDrawerSessions } from "./selectDrawerSessions.ts";
import { toDrawerSession } from "./toDrawerSession.ts";

export const listDrawerSessions = async ({ trx }: TCtx, { query: { page, pageSize, from, to, cashierId } }: { query: TDrawerSessionListQuery }) => {
  const rows = selectDrawerSessions(trx)
    .where((eb) =>
      eb.and([
        ...(from ? [eb("s.opened_at", ">=", manilaDayStart(from))] : []),
        ...(to ? [eb("s.opened_at", "<", sql<Date>`${manilaDayStart(to)} + interval '1 day'`)] : []),
        ...(cashierId ? [eb("s.cashier_id", "=", cashierId)] : []),
      ])
    )
    .orderBy("s.opened_at", "desc")
    .orderBy("s.id", "desc");

  const { items, ...paging } = await readPage(trx, { rows, page, pageSize });

  return { ...paging, items: items.map(toDrawerSession) };
};
