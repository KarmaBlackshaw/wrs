import type { TReportColumn, TReportTable } from "@wrs/contract/report";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import type { TReportRange } from "./toDateRange.ts";

type TReportRow = TReportTable["rows"][number];
type TReadRows<Row> = (ctx: TCtx, range: TReportRange) => Promise<Row[]>;
type TReportColumnSpec = Pick<TReportColumn, "label" | "format">;

export type TReport = { columns: TReportColumn[]; readRows: TReadRows<TReportRow> };

export const defineReport = <Row extends TReportRow>({
  columns,
  readRows,
}: {
  columns: Record<keyof NoInfer<Row>, TReportColumnSpec>;
  readRows: TReadRows<Row>;
}): TReport => ({
  columns: Object.entries<TReportColumnSpec>(columns).map(([key, { label, format }]) => ({
    key,
    label,
    format,
    align: format === "money" || format === "number" ? "right" : "left",
  })),
  readRows,
});
