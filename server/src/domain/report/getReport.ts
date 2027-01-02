import { reportSlugSchema, type TReportQuery, type TReportTable } from "@wrs/contract/report";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { reportNotFound } from "../../lib/errors/reportNotFound.ts";
import { REPORTS_BY_SLUG } from "./reportsBySlug.ts";
import { toReportRange } from "./toReportRange.ts";

export type TReportCall = { slug: string | null; readQuery: () => TReportQuery };

export const getReport = async (ctx: TCtx, { slug, readQuery }: TReportCall): Promise<TReportTable> => {
  const parsed = reportSlugSchema.safeParse(slug);

  if (!parsed.success) {
    throw reportNotFound(slug);
  }

  const range = toReportRange(readQuery(), ctx.now);
  const { columns, readRows } = REPORTS_BY_SLUG[parsed.data];
  const rows = await readRows(ctx, range);

  return { columns, rows };
};
