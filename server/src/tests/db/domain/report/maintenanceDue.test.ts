import { afterAll, beforeAll, expect, test } from "vitest";
import { insertConsumable } from "../../support/insertConsumable.ts";
import { insertMaintenanceLog } from "../../support/insertMaintenanceLog.ts";
import { insertMeterReading } from "../../support/insertMeterReading.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const COLUMNS = toExpectedColumns([
  ["item", "Item", "text"],
  ["lastReplaced", "Last replaced", "datetime"],
  ["litersSince", "Liters since", "number"],
  ["daysSince", "Days since", "number"],
  ["status", "Status", "text"],
]);

const M1 = toReportId(1201);
const M2 = toReportId(1202);
const M3 = toReportId(1203);
const M4 = toReportId(1200);
const GENERAL = toReportId(1205);
const M1_LOGGED_AT = "2026-06-01T00:00:00.000Z";
const M2_LOGGED_AT = "2026-06-05T00:00:00.000Z";
const M3_LOGGED_AT = "2026-06-05T16:00:00.000Z";

const NEVER = { item: "M4", lastReplaced: null, litersSince: null, daysSince: null, status: "Overdue" };

let reports: TReports;

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;

  const add = ({ id, name, createdAt, liters, days }: { id: string; name: string; createdAt: string; liters?: number; days?: number }) =>
    insertConsumable({ db, id, name, kind: "maintenance", intervalLiters: liters, intervalDays: days, createdAt });

  const log = (consumableId: string, at: string, meterLiters: number) => insertMaintenanceLog({ db, consumableId, at, meterLiters, loggedBy: ids.owner });

  await add({ id: M4, name: "M4", createdAt: "2026-06-20T00:00:00Z", liters: 1000 });
  await add({ id: M3, name: "M3", createdAt: "2026-01-03T00:00:00Z", days: 5 });
  await add({ id: M2, name: "M2", createdAt: "2026-01-03T00:00:00Z", liters: 5000 });
  await add({ id: M1, name: "M1", createdAt: "2026-01-02T00:00:00Z", liters: 10000, days: 100 });
  await insertConsumable({ db, id: GENERAL, name: "General", createdAt: "2026-01-01T00:00:00Z" });

  await insertMeterReading({ db, liters: 5000, at: M1_LOGGED_AT, loggedBy: ids.owner });
  await insertMeterReading({ db, liters: 9000, at: REPORT_EDGES.last, loggedBy: ids.owner });
  await insertMeterReading({ db, liters: 99999, at: REPORT_EDGES.after, loggedBy: ids.owner });

  await log(M1, "2026-05-01T00:00:00.000Z", 100);
  await log(M1, M1_LOGGED_AT, 2000);
  await log(M1, REPORT_EDGES.after, 9999);
  await log(M2, M2_LOGGED_AT, 5000);
  await log(M3, M3_LOGGED_AT, 8999);
  await log(GENERAL, M1_LOGGED_AT, 1);
});

afterAll(async () => {
  await reports.db.destroy();
});

test("each maintenance item measured at the end of the last day, oldest item first", async () => {
  const report = await reports.read({ slug: "maintenance-due", query: { from: REPORT_EDGES.from, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { item: "M1", lastReplaced: M1_LOGGED_AT, litersSince: 7000, daysSince: 10, status: "OK" },
      { item: "M2", lastReplaced: M2_LOGGED_AT, litersSince: 4000, daysSince: 6, status: "Due soon" },
      { item: "M3", lastReplaced: M3_LOGGED_AT, litersSince: 1, daysSince: 5, status: "Overdue" },
      NEVER,
    ],
  });
});

test("a range that ends today is measured at now, not at the end of today", async () => {
  const report = await reports.read({ slug: "maintenance-due", query: { to: REPORT_EDGES.to }, now: "2026-06-11T04:00:00.000Z" });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { item: "M1", lastReplaced: M1_LOGGED_AT, litersSince: 3000, daysSince: 10, status: "OK" },
      { item: "M2", lastReplaced: M2_LOGGED_AT, litersSince: 0, daysSince: 6, status: "OK" },
      { item: "M3", lastReplaced: M3_LOGGED_AT, litersSince: 0, daysSince: 5, status: "Overdue" },
      NEVER,
    ],
  });
});
