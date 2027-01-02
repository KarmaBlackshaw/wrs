import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, RIDER_ID } from "../support/employeeIds.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toSettingStatement } from "../support/toSettingStatement.ts";
import { toWaterReadingStatement } from "../support/toWaterReadingStatement.ts";

const SLUG = "water-quality";
const QUERY = { from: "2026-06-10", to: "2026-06-11" };
const NOON = "2026-06-10T04:00:00.000Z";
const CLEAR_RANGE = "delete from public.settings where key = 'water.tdsRangePpm'";

const toRange = (max: number, effectiveFrom: string) => toSettingStatement({ key: "water.tdsRangePpm", value: { min: 50, max }, effectiveFrom });

const READINGS: readonly Omit<Parameters<typeof toWaterReadingStatement>[0], "loggedBy">[] = [
  { n: 3, at: NOON, tds: 150, ph: 7.25 },
  { n: 2, at: NOON, tds: 50 },
  { n: 4, at: "2026-06-10T05:00:00.000Z", tds: 150.01, ph: 6.8 },
  { n: 5, at: "2026-06-11T15:59:59.999Z", tds: 200, ph: 8 },
  { n: 6, at: "2026-06-09T15:59:59.999Z", tds: 1 },
  { n: 7, at: "2026-06-11T16:00:00.000Z", tds: 2 },
];

const SETUP = [
  CLEAR_RANGE,
  toRange(150, "2026-01-01T00:00:00Z"),
  toRange(300, "2026-06-11T00:00:00Z"),
  toWaterReadingStatement({ n: 1, at: "2026-06-09T16:00:00.000Z", tds: 49.99, ph: 6.5, loggedBy: RIDER_ID }),
  ...READINGS.map((reading) => toWaterReadingStatement({ ...reading, loggedBy: CASHIER_ID })),
];

export const waterQualityCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: QUERY, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2026-06-01", to: "2026-06-02" }, setup: SETUP }),
  toReportCase({
    name: "no allowed range set",
    slug: SLUG,
    query: QUERY,
    setup: [CLEAR_RANGE, toWaterReadingStatement({ n: 1, at: NOON, tds: 9999, loggedBy: CASHIER_ID })],
  }),
];
