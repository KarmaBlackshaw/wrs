import type { TWrittenCase } from "../../types.ts";
import { toConsumableStatement } from "../support/toConsumableStatement.ts";
import { toMaintenanceLogStatement } from "../support/toMaintenanceLogStatement.ts";
import { toMeterReadingStatement } from "../support/toMeterReadingStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const SLUG = "maintenance-due";
const LAST = "2026-06-11T15:59:59.999Z";
const AFTER = "2026-06-11T16:00:00.000Z";
const LOGGED_AT = "2026-06-01T00:00:00.000Z";

const LOGS: readonly [consumable: number, at: string, meterLiters: number][] = [
  [1, "2026-05-01T00:00:00.000Z", 100],
  [1, LOGGED_AT, 2000],
  [1, AFTER, 9999],
  [2, "2026-06-05T00:00:00.000Z", 5000],
  [3, "2026-06-05T16:00:00.000Z", 8999],
  [5, LOGGED_AT, 1],
];

const SETUP = [
  toConsumableStatement({ n: 4, name: "M4", kind: "maintenance", intervalLiters: 1000, createdAt: "2026-06-20T00:00:00Z" }),
  toConsumableStatement({ n: 3, name: "M3", kind: "maintenance", intervalDays: 5, createdAt: "2026-01-03T00:00:00Z" }),
  toConsumableStatement({ n: 2, name: "M2", kind: "maintenance", intervalLiters: 5000, createdAt: "2026-01-03T00:00:00Z" }),
  toConsumableStatement({ n: 1, name: "M1", kind: "maintenance", intervalLiters: 10000, intervalDays: 100, createdAt: "2026-01-02T00:00:00Z" }),
  toConsumableStatement({ n: 5, name: "General", createdAt: "2026-01-01T00:00:00Z" }),
  toMeterReadingStatement({ n: 1, liters: 5000, at: LOGGED_AT }),
  toMeterReadingStatement({ n: 2, liters: 9000, at: LAST }),
  toMeterReadingStatement({ n: 3, liters: 99999, at: AFTER }),
  ...LOGS.map(([consumable, at, meterLiters], index) => toMaintenanceLogStatement({ n: index + 1, consumable, at, meterLiters })),
];

export const maintenanceDueCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: "2026-06-10", to: "2026-06-11" }, setup: SETUP }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: "2026-06-10", to: "2026-06-11" }, setup: [] }),
  toReportCase({ name: "a range that ends today", slug: SLUG, query: { to: "2026-06-11" }, now: "2026-06-11T04:00:00.000Z", setup: SETUP }),
];
