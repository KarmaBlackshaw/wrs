import type { THoldingListQuery } from "@wrs/contract/container";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { selectHoldings } from "./selectHoldings.ts";

export const listHoldings = async ({ trx, can }: TCtx, { query: { page, pageSize, locationKind, containerType, at } }: { query: THoldingListQuery }) => {
  if (!can("inventory.view") && locationKind !== "station") {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can only view station holdings." });
  }

  const asOf = at ? sql<Date>`${manilaDayStart(at)} + interval '1 day' - interval '1 millisecond'` : undefined;

  const rows = selectHoldings(trx, asOf).where((eb) =>
    eb.and([
      locationKind ? eb("h.locationKind", "=", locationKind) : eb("h.locationKind", "<>", "external"),
      ...(containerType ? [eb("h.containerType", "=", containerType)] : []),
    ])
  );

  const holdings = await readPage(trx, { rows, page, pageSize });

  return holdings;
};
