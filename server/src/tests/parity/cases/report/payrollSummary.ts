import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import { OWNER_ID } from "../../constants/employees.ts";
import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "../support/employeeIds.ts";
import { toPayLineStatement } from "../support/toPayLineStatement.ts";
import { toPayRunStatement } from "../support/toPayRunStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";
import { toSqlText } from "../support/toSqlText.ts";

const { from, to } = REPORT_EDGES;

const NAMES = [
  { id: CASHIER_ID, firstName: "Bea", lastName: "Zamora" },
  { id: RIDER_ID, firstName: "Ana", lastName: "de Leon" },
  { id: SECOND_RIDER_ID, firstName: "Ana", lastName: "Dea" },
  { id: MULTI_ID, firstName: "Ana", lastName: "Ñunez" },
  { id: WASHER_ID, firstName: "Ana", lastName: "Zamora" },
  { id: HELPER_ID, firstName: "Ana", lastName: "Zamora" },
];

const toDeduction = (amount: number): Omit<TPayLineDeduction, "note"> => ({ kind: "advance", amount, refId: null });

const OUTSIDE: Parameters<typeof toPayRunStatement>[0][] = [
  { n: 3, start: "2026-06-01", end: "2026-06-09", status: "finalized" },
  { n: 4, start: "2026-06-12", end: "2026-06-18", status: "finalized" },
  { n: 5, start: "2026-06-10", end: "2026-06-11", status: "draft" },
];

const ROWS = [
  ...NAMES.map(
    ({ id, firstName, lastName }) => `update public.employees set first_name = ${toSqlText(firstName)}, last_name = ${toSqlText(lastName)} where id = '${id}'`
  ),
  toPayRunStatement({ n: 6, start: "2026-06-01", end: "2026-06-30", frequency: "monthly", status: "finalized" }),
  toPayLineStatement({ run: 6, employeeId: CASHIER_ID, base: 61, incentive: 62, net: 63 }),
  toPayRunStatement({ n: 1, start: "2026-06-01", end: "2026-06-10", status: "finalized" }),
  toPayLineStatement({ run: 1, employeeId: CASHIER_ID, base: 51, incentive: 52, net: 53 }),
  toPayLineStatement({ run: 1, employeeId: HELPER_ID, base: 41, incentive: 42, net: 43 }),
  toPayLineStatement({ run: 1, employeeId: WASHER_ID, base: 31, incentive: 32, net: 33 }),
  toPayLineStatement({ run: 1, employeeId: MULTI_ID, base: 21, incentive: 22, net: 23 }),
  toPayLineStatement({
    run: 1,
    employeeId: SECOND_RIDER_ID,
    base: 11,
    incentive: 12,
    deductions: [toDeduction(2_000_000_000), toDeduction(2_000_000_000)],
    net: 13,
  }),
  toPayLineStatement({ run: 1, employeeId: RIDER_ID, base: 1, incentive: 2, net: 3 }),
  toPayRunStatement({ n: 2, start: "2026-06-11", end: "2026-06-17", status: "finalized" }),
  toPayLineStatement({
    run: 2,
    employeeId: OWNER_ID,
    base: 1000,
    incentive: 200,
    deductions: [toDeduction(30), toDeduction(4)],
    adjustments: 999,
    creditHeld: 555,
    net: 1166,
  }),
  ...OUTSIDE.flatMap((run) => [toPayRunStatement(run), toPayLineStatement({ run: run.n, employeeId: CASHIER_ID, base: 99, net: 99 })]),
];

export const payrollSummaryCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: "payroll-summary", query: { from, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: "payroll-summary", query: { from: "2030-01-01", to: "2030-01-02" }, setup: ROWS }),
];
