import type { THoldingListQuery } from "@wrs/contract/container";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { containerHoldings } from "./containerHoldings.ts";
import { locationLabel } from "./locationLabel.ts";

export const listHoldings = async ({ trx, can }: TCtx, { query: { page, pageSize, locationKind, containerType, at } }: { query: THoldingListQuery }) => {
  if (!can("inventory.view") && locationKind !== "station") {
    throw new DomainError({ statusCode: 403, code: "auth.role_forbidden", message: "Your role can only view station holdings." });
  }

  const asOf = at ? sql<Date>`${manilaDayStart(at)} + interval '1 day' - interval '1 millisecond'` : undefined;

  const label = locationLabel({
    kind: sql.ref("h.locationKind"),
    riderName: sql<string>`r.first_name || ' ' || r.last_name`,
    customerName: sql<string>`c.first_name || ' ' || c.last_name`,
  });

  const rows = trx
    .selectFrom(containerHoldings(asOf).as("h"))
    .leftJoin("employees as r", "r.id", "h.locationId")
    .leftJoin("customers as c", "c.id", "h.locationId")
    .select(["h.locationKind", "h.locationId", label.as("label"), "h.containerType", "h.full", "h.empty"])
    .where((eb) =>
      eb.and([
        eb.or([eb("h.full", "<>", 0), eb("h.empty", "<>", 0)]),
        locationKind ? eb("h.locationKind", "=", locationKind) : eb("h.locationKind", "<>", "external"),
        ...(containerType ? [eb("h.containerType", "=", containerType)] : []),
      ])
    )
    .orderBy((eb) => eb.cast<string>("h.locationKind", "text"))
    .orderBy(label, (order) => order.collate("und-x-icu"))
    .orderBy("h.containerType")
    .orderBy("h.locationId");

  const holdings = await readPage(trx, { rows, page, pageSize });

  return holdings;
};
