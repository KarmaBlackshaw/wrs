import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction } from "../types.ts";
import { END, RACE_DRAFT, START, toCall, toCase, toFinalize, toHired, toMissingSetting, toPastRun, toPlan, type TCaseOptions } from "./payRun.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toAbsenceStatement } from "./support/toAbsenceStatement.ts";
import { toInstallmentStatement } from "./support/toInstallmentStatement.ts";
import { toLoanStatement } from "./support/toLoanStatement.ts";
import { toPayLineStatement } from "./support/toPayLineStatement.ts";
import { toPayRunId } from "./support/toPayRunId.ts";
import { toPayRunStatement } from "./support/toPayRunStatement.ts";

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };
const AS_WASHER = { actorId: WASHER_ID, workspace: "staff" };

const toLine = (run: number, employeeId: string, net: number) => toPayLineStatement({ run, employeeId, base: Math.abs(net) + 7, net });

const RUNS = [
  toPastRun(1, "2026-02-09", "2026-02-15", "weekly"),
  toPastRun(4, "2026-02-01", "2026-02-15"),
  toPastRun(3, "2026-01-01", "2026-01-31", "monthly"),
  toPayRunStatement({ n: 2, start: START, end: END }),
  toPastRun(5, "2026-01-01", "2026-01-07", "weekly"),
  `update public.pay_runs set finalized_at = null where id = '${toPayRunId(5)}'`,
  toLine(1, RIDER_ID, 101),
  toLine(4, RIDER_ID, 404),
  toLine(3, RIDER_ID, -303),
  toLine(2, RIDER_ID, 202),
  toLine(5, RIDER_ID, 505),
  toLine(1, CASHIER_ID, 111),
  toLine(4, CASHIER_ID, 444),
  toLine(3, MULTI_ID, 777),
  toLine(4, OWNER_ID, 888),
];

const LOANS = [
  toLoanStatement({ n: 1, status: "paid", principal: 1001, createdAt: "2026-01-05T00:00:00.000Z" }),
  toLoanStatement({ n: 2, createdAt: "2026-01-10T00:00:00.000Z", principal: 2002 }),
  toLoanStatement({ n: 3, status: "released", principal: 3003, createdAt: "2026-01-10T00:00:00.000Z" }),
  toLoanStatement({ n: 4, employeeId: CASHIER_ID, status: "released", principal: 4004, createdAt: "2026-01-20T00:00:00.000Z" }),
  toInstallmentStatement({ loan: 1, seq: 1, due: "2026-02-15", principalPart: 1001, interestPart: 20, isPaid: true }),
  toInstallmentStatement({ loan: 3, seq: 3, due: "2026-04-30", principalPart: 1001, interestPart: 13 }),
  toInstallmentStatement({ loan: 3, seq: 1, due: "2026-02-28", principalPart: 1001, interestPart: 11, isPaid: true }),
  toInstallmentStatement({ loan: 3, seq: 2, due: "2026-03-31", principalPart: 1001, interestPart: 12 }),
  toInstallmentStatement({ loan: 4, seq: 1, due: "2026-03-31", principalPart: 4004, interestPart: 40 }),
];

const LEAVE = [
  toPlan({ n: 1, employeeId: RIDER_ID, baseRate: 1300, ptoDaysOverride: 9 }),
  toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-03-02", to: "2026-03-04" }),
  toAbsenceStatement({ n: 2, employeeId: CASHIER_ID, from: "2026-03-09", to: "2026-03-09" }),
];

const EVERYTHING = [...RUNS, ...LOANS, ...LEAVE];

const AROUND_THE_YEAR = [toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-12-30", to: "2027-01-03" })];

const toSummaryCase = (name: string, { setup = EVERYTHING, actor = AS_RIDER, ...options }: TCaseOptions = {}) => toCase(name, {}, { ...options, setup, actor });

const SUMMARY_CASES = [
  toSummaryCase("payslips, loans and leave of the rider"),
  toSummaryCase("the same rows seen by the cashier", { actor: AS_CASHIER }),
  toSummaryCase("the owner sees only the own rows", { actor: { actorId: OWNER_ID, workspace: "owner" } }),
  toSummaryCase("an employee with two workspaces", { actor: { actorId: MULTI_ID, workspace: "cashier" } }),
  toSummaryCase("an employee without rows", { actor: AS_WASHER }),
  toSummaryCase("a plan with its own leave days needs no setting", { setup: [...EVERYTHING, toMissingSetting("pto.daysPerYear")] }),
  toSummaryCase("a plan without leave days and without the setting", {
    actor: AS_WASHER,
    setup: [toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1300 }), toMissingSetting("pto.daysPerYear")],
  }),
  toSummaryCase("the last moment of 2026 in Manila", { actor: AS_WASHER, setup: AROUND_THE_YEAR, now: "2026-12-31T15:59:59.999Z" }),
  toSummaryCase("the first moment of 2027 in Manila", { actor: AS_WASHER, setup: AROUND_THE_YEAR, now: "2026-12-31T16:00:00.000Z" }),
  toSummaryCase("somebody hired inside the year", { actor: AS_WASHER, setup: [toHired(WASHER_ID, "2026-05-17")] }),
];

export const meCases: TCasesByFunction = {
  get_me_summary: {
    ...rpcContract.get_me_summary,
    cases: SUMMARY_CASES,
    races: [
      {
        name: "a read does not wait for a finalize",
        setup: RACE_DRAFT,
        first: toFinalize(),
        second: { ...toCall("get_me_summary", {}), ...AS_RIDER },
      },
    ],
  },
};
