import type { TSalesListQuery } from "@wrs/contract/sale";
import { sql } from "kysely";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { isoText } from "../../lib/dates/isoText.ts";
import { manilaDayStart } from "../../lib/dates/manilaDayStart.ts";
import { readPage } from "../../lib/lists/readPage.ts";
import { saleLines } from "./saleLines.ts";
import { saleVoidStatus } from "./saleVoidStatus.ts";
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
      saleVoidStatus({ id: eb.ref("s.id"), refType: eb.ref("s.voidRefType"), voidedAt: eb.ref("s.voidedAt") }).as("voidStatus"),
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
