import { afterAll, beforeAll, expect, test } from "vitest";
import { insertContainerCount } from "../../support/insertContainerCount.ts";
import { insertContainerType } from "../../support/insertContainerType.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";

const COLUMNS = toExpectedColumns([
  ["date", "Date", "date"],
  ["type", "Type", "text"],
  ["countedFull", "Counted full", "number"],
  ["expectedFull", "Expected full", "number"],
  ["varianceFull", "Variance full", "number"],
  ["countedEmpty", "Counted empty", "number"],
  ["expectedEmpty", "Expected empty", "number"],
  ["varianceEmpty", "Variance empty", "number"],
]);

const COUNTS: readonly [date: string, containerType: string, full: number, empty: number, expectedFull: number, expectedEmpty: number][] = [
  ["2026-06-10", "round", 50, 60, 48, 65],
  ["2026-06-10", "jug", 11, 12, 21, 32],
  ["2026-06-11", "slim", 100, 200, 97, 204],
  ["2026-06-10", "slim", 70, 80, 69, 88],
  ["2026-06-09", "round", 1, 1, 1, 1],
  ["2026-06-12", "round", 2, 2, 2, 2],
];

let reports: TReports;

beforeAll(async () => {
  reports = await openReports();
  const { db, ids } = reports;

  await insertContainerType({ db, code: "jug" });

  for (const [date, containerType, full, empty, expectedFull, expectedEmpty] of COUNTS) {
    await insertContainerCount({ db, date, containerType, full, empty, expectedFull, expectedEmpty, createdBy: ids.owner });
  }
});

afterAll(async () => {
  await reports.db.destroy();
});

test("the counts of the days in the range, newest day first and by type code inside a day", async () => {
  const report = await reports.read({ slug: "container-count-variance", query: { from: REPORT_EDGES.from, to: REPORT_EDGES.to } });

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      {
        date: "2026-06-11",
        type: "Slim",
        countedFull: 100,
        expectedFull: 97,
        varianceFull: 3,
        countedEmpty: 200,
        expectedEmpty: 204,
        varianceEmpty: -4,
      },
      {
        date: "2026-06-10",
        type: "jug",
        countedFull: 11,
        expectedFull: 21,
        varianceFull: -10,
        countedEmpty: 12,
        expectedEmpty: 32,
        varianceEmpty: -20,
      },
      { date: "2026-06-10", type: "Round", countedFull: 50, expectedFull: 48, varianceFull: 2, countedEmpty: 60, expectedEmpty: 65, varianceEmpty: -5 },
      { date: "2026-06-10", type: "Slim", countedFull: 70, expectedFull: 69, varianceFull: 1, countedEmpty: 80, expectedEmpty: 88, varianceEmpty: -8 },
    ],
  });
});
