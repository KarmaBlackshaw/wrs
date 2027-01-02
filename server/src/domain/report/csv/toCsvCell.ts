import type { TReportColumn } from "@wrs/contract/report";
import { toManilaDateTime } from "../../../lib/dates/toManilaDateTime.ts";

export const toCsvCell = ({ value, format }: { value: string | number | null | undefined; format: TReportColumn["format"] }) => {
  if (value == null) {
    return "";
  }

  if (typeof value === "number") {
    return format === "money" ? (value / 100).toFixed(2) : String(value);
  }

  if (format === "datetime") {
    return toManilaDateTime(new Date(value));
  }

  return /^[=+@\t\r-]/.test(value) ? `'${value}` : value;
};
