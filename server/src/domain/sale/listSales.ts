import type { TSalesListQuery, TVoidStatus } from "@wrs/contract/sale";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { saleLines } from "./saleLines.ts";
import { selectSales } from "./selectSales.ts";

export const listSales = async ({ trx }: TCtx, { query: { page, pageSize, from, to, paymentType, source } }: { query: TSalesListQuery }) => {
  const matches = selectSales(trx).where((eb) =>
    eb.and([
      ...(from ? [eb("s.createdAt", ">=", manilaDayStart(from))] : []),
      ...(to ? [eb("s.createdAt", "<", sql<Date>`${manilaDayStart(to)} + interval '1 day'`)] : []),
      ...(paymentType ? [eb("s.paymentType", "=", paymentType)] : []),
      ...(source ? [eb("s.source", "=", source)] : []),
    ])
  );

  const rows = matches
    .select((eb) => [
      "s.id",
      "s.source",
      isoText(eb.ref("s.createdAt")).as("createdAt"),
      "s.customerName",
      "s.byName",
      saleLines(eb.ref("s.id")).as("lines"),
      "s.amount",
      "s.paymentType",
      eb
        .case()
        .when("s.voidedAt", "is not", null)
        .then(sql<TVoidStatus>`'voided'`)
        .when(
          eb.exists(
            eb
              .selectFrom("voids as v")
              .select("v.id")
              .whereRef("v.ref_type", "=", "s.voidRefType")
              .whereRef("v.ref_id", "=", "s.id")
              .where("v.status", "=", "pending")
          )
        )
        .then(sql<TVoidStatus>`'pending'`)
        .else(sql<TVoidStatus>`'none'`)
        .end()
        .as("voidStatus"),
    ])
    .orderBy("s.createdAt", "desc")
    .orderBy("s.id", "desc");

  const sales = await readPage(trx, { rows, page, pageSize });

  const totals = await matches
    .select((eb) => [eb.fn.coalesce(eb.fn.sum<number>("s.amount"), eb.lit(0)).as("amount"), eb.fn.countAll<number>().as("count")])
    .where("s.voidedAt", "is", null)
    .executeTakeFirstOrThrow();

  return { ...sales, totals };
};
