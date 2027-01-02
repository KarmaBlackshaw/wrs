import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { clearReportData } from "../../support/clearReportData.ts";
import { insertSetting } from "../../support/insertSetting.ts";
import { insertWaterReading } from "../../support/insertWaterReading.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const COLUMNS = toExpectedColumns([
  ["date", "Date", "datetime"],
  ["tds", "TDS", "number"],
  ["ph", "pH", "number"],
  ["outOfRange", "Out of range", "text"],
  ["by", "Logged by", "text"],
]);

const QUERY = { from: REPORT_EDGES.from, to: REPORT_EDGES.to };

type TReading = { slot: number; at: string; tds: number; ph?: number; loggedBy?: string; createdAt?: string };

let reports: TReports;

const record = ({ slot, loggedBy = reports.ids.cora, ...reading }: TReading) =>
  insertWaterReading({ db: reports.db, id: toReportId(slot), loggedBy, ...reading });

const clearRange = () => reports.db.deleteFrom("settings").where("key", "=", "water.tdsRangePpm").execute();

beforeAll(async () => {
  reports = await openReports();
});

beforeEach(async () => {
  await clearReportData(reports.db);
  await clearRange();
});

afterAll(async () => {
  await reports.db.destroy();
});

test("the readings of the range, newest first, each judged by the allowed range of its own moment", async () => {
  const { db, ids, read } = reports;

  await insertSetting({ db, key: "water.tdsRangePpm", value: { min: 50, max: 150 }, effectiveFrom: "2026-01-01T00:00:00Z" });
  await insertSetting({ db, key: "water.tdsRangePpm", value: { min: 50, max: 300 }, effectiveFrom: "2026-06-11T00:00:00Z" });
  await record({ slot: 1308, at: REPORT_EDGES.first, tds: 49.99, ph: 6.5, loggedBy: ids.rico, createdAt: REPORT_EDGES.before });
  await record({ slot: 1303, at: REPORT_EDGES.noon, tds: 150, ph: 7.25 });
  await record({ slot: 1302, at: REPORT_EDGES.noon, tds: 50 });
  await record({ slot: 1304, at: "2026-06-10T05:00:00.000Z", tds: 150.01, ph: 6.8 });
  await record({ slot: 1305, at: REPORT_EDGES.last, tds: 200, ph: 8 });
  await record({ slot: 1306, at: REPORT_EDGES.before, tds: 1, createdAt: REPORT_EDGES.noon });
  await record({ slot: 1307, at: REPORT_EDGES.after, tds: 2, createdAt: REPORT_EDGES.noon });

  const report = await read({ slug: "water-quality", query: QUERY });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { date: REPORT_EDGES.last, tds: 200, ph: 8, outOfRange: "No", by: "Cora Reyes" },
      { date: "2026-06-10T05:00:00.000Z", tds: 150.01, ph: 6.8, outOfRange: "Yes", by: "Cora Reyes" },
      { date: REPORT_EDGES.noon, tds: 150, ph: 7.25, outOfRange: "No", by: "Cora Reyes" },
      { date: REPORT_EDGES.noon, tds: 50, ph: null, outOfRange: "No", by: "Cora Reyes" },
      { date: REPORT_EDGES.first, tds: 49.99, ph: 6.5, outOfRange: "Yes", by: "Rico Santos" },
    ],
  });
});

test("no reading is out of range while no allowed range is set", async () => {
  await record({ slot: 1301, at: REPORT_EDGES.noon, tds: 9999 });

  const report = await reports.read({ slug: "water-quality", query: QUERY });

  expect(report).toEqual({ columns: COLUMNS, rows: [{ date: REPORT_EDGES.noon, tds: 9999, ph: null, outOfRange: "No", by: "Cora Reyes" }] });
});
