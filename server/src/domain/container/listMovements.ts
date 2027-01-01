import type { TMovementListQuery } from "@wrs/contract/container";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectMovements } from "./selectMovements.ts";

export const listMovements = async ({ trx }: TCtx, { query: { page, pageSize, from, to, type, location, customerId } }: { query: TMovementListQuery }) => {
  const rows = selectMovements(trx)
    .where((eb) =>
      eb.and([
        ...(type ? [eb("m.type", "=", type)] : []),
        ...(from ? [eb("m.created_at", ">=", manilaDayStart(from))] : []),
        ...(to ? [eb("m.created_at", "<", sql<Date>`${manilaDayStart(to)} + interval '1 day'`)] : []),
        ...(location ? [eb.or([eb("m.from_location", "=", location), eb("m.to_location", "=", location)])] : []),
        ...(customerId ? [eb("m.customer_id", "=", customerId)] : []),
      ])
    )
    .orderBy("m.created_at", "desc")
    .orderBy("m.id", "desc");

  const movements = await readPage(trx, { rows, page, pageSize });

  return movements;
};
