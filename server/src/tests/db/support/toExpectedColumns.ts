import type { TReportColumn } from "@wrs/contract/report";

type TColumnTriple = readonly [key: string, label: string, format: TReportColumn["format"]];

export const toExpectedColumns = (triples: readonly TColumnTriple[]): TReportColumn[] =>
  triples.map(([key, label, format]) => ({ key, label, align: format === "money" || format === "number" ? "right" : "left", format }));
