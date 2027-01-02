import type { TReportTable } from "@wrs/contract/report";
import { toCsvCell } from "./toCsvCell.ts";
import { toCsvLine } from "./toCsvLine.ts";

export const toReportCsv = ({ columns, rows }: TReportTable) => {
  const header = toCsvLine(columns.map(({ label }) => label));
  const lines = rows.map((row) => toCsvLine(columns.map(({ key, format }) => toCsvCell({ value: row[key], format }))));

  return [header, ...lines].join("");
};
