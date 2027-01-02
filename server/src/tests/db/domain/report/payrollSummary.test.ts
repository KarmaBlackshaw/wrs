import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const FIRST_RUN_ID = toReportId(1201);
const SECOND_RUN_ID = toReportId(1202);
const MONTHLY_RUN_ID = toReportId(1206);

const EMPLOYEES = {
  beaZamora: { id: toReportId(1210), firstName: "Bea", lastName: "Zamora" },
  deLeon: { id: toReportId(1216), firstName: "Ana", lastName: "de Leon" },
  dea: { id: toReportId(1212), firstName: "Cal", lastName: "Dea" },
  nunez: { id: toReportId(1213), firstName: "Ana", lastName: "Ñunez" },
  zamoraFirst: { id: toReportId(1214), firstName: "ana", lastName: "Zamora" },
  zamoraSecond: { id: toReportId(1215), firstName: "ana", lastName: "Zamora" },
};

const COLUMNS = toExpectedColumns([
  ["period", "Period", "text"],
  ["employee", "Employee", "text"],
  ["base", "Base", "money"],
  ["incentive", "Incentive", "money"],
  ["deductions", "Deductions", "money"],
  ["net", "Net", "money"],
]);

let desk: TReports;

const toDeduction = (amount: number): TPayLineDeduction => ({ kind: "advance", amount, refId: null, note: null });

beforeAll(async () => {
  desk = await openReports();
  const { db, ids } = desk;

  for (const employee of Object.values(EMPLOYEES)) {
    await insertEmployee({ db, roleId: BUILTIN_ROLE_IDS.rider, ...employee });
  }

  const addRun = (run: Omit<Parameters<typeof insertPayRun>[0], "db">) => insertPayRun({ db, status: "finalized", ...run });
  const addLine = (line: Omit<Parameters<typeof insertPayLine>[0], "db">) => insertPayLine({ db, ...line });

  await addRun({ id: MONTHLY_RUN_ID, frequency: "monthly", periodStart: "2026-06-01", periodEnd: "2026-06-30" });
  await addLine({ runId: MONTHLY_RUN_ID, employeeId: ids.cora, base: 61, incentive: 62, net: 63 });

  await addRun({ id: FIRST_RUN_ID, periodStart: "2026-06-01", periodEnd: "2026-06-10" });
  await addLine({ runId: FIRST_RUN_ID, employeeId: EMPLOYEES.beaZamora.id, base: 51, incentive: 52, net: 53 });
  await addLine({ runId: FIRST_RUN_ID, employeeId: EMPLOYEES.zamoraSecond.id, base: 41, incentive: 42, net: 43 });
  await addLine({ runId: FIRST_RUN_ID, employeeId: EMPLOYEES.zamoraFirst.id, base: 31, incentive: 32, net: 33 });
  await addLine({ runId: FIRST_RUN_ID, employeeId: EMPLOYEES.nunez.id, base: 21, incentive: 22, net: 23 });

  await addLine({
    runId: FIRST_RUN_ID,
    employeeId: EMPLOYEES.dea.id,
    base: 11,
    incentive: 12,
    deductions: [toDeduction(2_000_000_000), toDeduction(2_000_000_000)],
    net: 13,
  });

  await addLine({ runId: FIRST_RUN_ID, employeeId: EMPLOYEES.deLeon.id, base: 1, incentive: 2, net: 3 });

  await addRun({ id: SECOND_RUN_ID, periodStart: "2026-06-11", periodEnd: "2026-06-17" });

  await addLine({
    runId: SECOND_RUN_ID,
    employeeId: ids.rico,
    base: 1000,
    incentive: 200,
    deductions: [toDeduction(30), toDeduction(4)],
    adjustments: 999,
    creditHeld: 555,
    net: 1166,
  });

  const outside: Omit<Parameters<typeof insertPayRun>[0], "db">[] = [
    { periodStart: "2026-06-01", periodEnd: "2026-06-09" },
    { periodStart: "2026-06-12", periodEnd: "2026-06-18" },
    { periodStart: "2026-06-10", periodEnd: "2026-06-11", status: "draft" },
  ];

  for (const run of outside) {
    const runId = await addRun(run);
    await addLine({ runId, employeeId: ids.cora, base: 99, net: 99 });
  }
});

afterAll(async () => {
  await desk.db.destroy();
});

test("lists the lines of the finalized runs that touch the range, by period, run and name", async () => {
  const report = await desk.read({ slug: "payroll-summary", query: { from: REPORT_EDGES.from, to: REPORT_EDGES.to } });

  const firstPeriod = "2026-06-01 - 2026-06-10";

  expect(report).toEqual({
    columns: COLUMNS,
    rows: [
      { period: "2026-06-11 - 2026-06-17", employee: "Rico Santos", base: 1000, incentive: 200, deductions: 34, net: 1166 },
      { period: firstPeriod, employee: "Ana de Leon", base: 1, incentive: 2, deductions: 0, net: 3 },
      { period: firstPeriod, employee: "Cal Dea", base: 11, incentive: 12, deductions: 4_000_000_000, net: 13 },
      { period: firstPeriod, employee: "Ana Ñunez", base: 21, incentive: 22, deductions: 0, net: 23 },
      { period: firstPeriod, employee: "ana Zamora", base: 31, incentive: 32, deductions: 0, net: 33 },
      { period: firstPeriod, employee: "ana Zamora", base: 41, incentive: 42, deductions: 0, net: 43 },
      { period: firstPeriod, employee: "Bea Zamora", base: 51, incentive: 52, deductions: 0, net: 53 },
      { period: "2026-06-01 - 2026-06-30", employee: "Cora Reyes", base: 61, incentive: 62, deductions: 0, net: 63 },
    ],
  });
});
