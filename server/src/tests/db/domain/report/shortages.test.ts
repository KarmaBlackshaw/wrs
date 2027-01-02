import { afterAll, beforeAll, expect, test } from "vitest";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { insertShortage } from "../../support/insertShortage.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const { from, to, before, first, noon, last, after } = REPORT_EDGES;

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every shortage recorded in the range shows its status, newest first and then by id", async () => {
  const { db, ids } = desk;
  const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-07", status: "finalized" });

  await insertShortage({ db, id: toReportId(701), employeeId: ids.rico, source: "trip", cash: 101, containers: 1, createdAt: first });
  await insertShortage({ db, id: toReportId(702), employeeId: ids.ben, source: "drawer", cash: 202, containers: 2, createdAt: last, excludedRunId: runId });

  await insertShortage({
    db,
    id: toReportId(703),
    employeeId: ids.rico,
    source: "trip",
    cash: 303,
    containers: 3,
    createdAt: noon,
    deductedRunId: runId,
    dismissedAt: noon,
  });

  await insertShortage({
    db,
    id: toReportId(704),
    employeeId: ids.ben,
    source: "drawer",
    cash: 404,
    containers: 4,
    createdAt: noon,
    dismissedAt: noon,
    excludedRunId: runId,
  });

  await insertShortage({ db, employeeId: ids.rico, cash: 5, createdAt: before });
  await insertShortage({ db, employeeId: ids.rico, cash: 6, createdAt: after });

  const report = await desk.read({ slug: "shortages", query: { from, to } });

  expect(report).toEqual({
    columns: toExpectedColumns([
      ["date", "Date", "date"],
      ["employee", "Employee", "text"],
      ["source", "Source", "text"],
      ["cash", "Cash", "money"],
      ["containers", "Containers", "number"],
      ["status", "Status", "text"],
    ]),
    rows: [
      { date: "2026-06-11", employee: "Ben Uy", source: "Drawer", cash: 202, containers: 2, status: "Excluded" },
      { date: "2026-06-10", employee: "Ben Uy", source: "Drawer", cash: 404, containers: 4, status: "Dismissed" },
      { date: "2026-06-10", employee: "Rico Santos", source: "Trip", cash: 303, containers: 3, status: "Deducted" },
      { date: "2026-06-10", employee: "Rico Santos", source: "Trip", cash: 101, containers: 1, status: "Pending" },
    ],
  });
});
