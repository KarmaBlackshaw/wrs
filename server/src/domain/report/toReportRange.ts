import { isoDateSchema } from "@wrs/contract/common";
import type { TReportQuery } from "@wrs/contract/report";
import { DAY_MS } from "../../constants/date.ts";
import { toManilaIsoDate } from "../../lib/dates/toManilaIsoDate.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { toDateRange } from "./toDateRange.ts";

const RANGE_MAX_DAYS = 92;
const DEFAULT_RANGE_DAYS = 30;

export const toReportRange = (query: TReportQuery, now: Date) => {
  const to = query.to ?? toManilaIsoDate(now);
  const from = query.from ?? new Date(Date.parse(to) - (DEFAULT_RANGE_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);

  if (Date.parse(to) - Date.parse(from) >= RANGE_MAX_DAYS * DAY_MS) {
    throw new DomainError({
      statusCode: 400,
      code: "validation",
      message: `The date range can't be longer than ${RANGE_MAX_DAYS} days.`,
      details: { field: "from" },
    });
  }

  if (!isoDateSchema.safeParse(from).success) {
    throw invalidField("from");
  }

  return toDateRange({ from, to });
};
