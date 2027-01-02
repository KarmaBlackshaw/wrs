import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import {
  ADJUSTMENTS,
  CLEAR,
  DRAFT,
  DRAFT_RUN,
  END,
  FULL,
  LOST_PLAN,
  RACE_DRAFT,
  START,
  STORED_ADJUSTMENTS,
  STORED_LINES,
  UNKNOWN_RUN_ID,
  WITHOUT_THE_CAP,
  toCall,
  toCase,
  toChangedDays,
  toFinalize,
  toPastRun,
  toPlan,
  toRecompute,
  type TCaseOptions,
} from "./payRun.ts";
import { BAD_BODIES } from "./support/badBodies.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toLoanId } from "./support/toLoanId.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toPayAdjustmentStatement } from "./support/toPayAdjustmentStatement.ts";
import { toPayLineStatement, type TPayLineSetup } from "./support/toPayLineStatement.ts";
import { toPayRunId } from "./support/toPayRunId.ts";
import { toPayRunStatement } from "./support/toPayRunStatement.ts";
import { toShortageId } from "./support/toShortageId.ts";
import { toShortageStatement } from "./support/toShortageStatement.ts";

type TWriteOptions = TCaseOptions & { id?: string | null };
type TDaysOptions = TWriteOptions & { employeeId?: string | null };
type TShortageOptions = TWriteOptions & { shortageId?: string | null };
type TDeductions = NonNullable<TPayLineSetup["deductions"]>;

const LATER = "2026-04-15T04:00:00.001Z";
const REASON = "Disputed";
const MAX_INT = 2_147_483_647;
const MIN_INT = -2_147_483_648;
const CAPS_ID = "00000000-0000-4000-8000-0001000000ab";

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };

const FINALIZED = [...FULL, toPastRun(2, START, END), toPayLineStatement({ run: 2, employeeId: RIDER_ID })];

const HELPER_PLAN = toPlan({ n: 4, employeeId: HELPER_ID, baseRate: 900 });

const LINE_IN_ANOTHER_RUN = [
  ...DRAFT,
  HELPER_PLAN,
  toPayRunStatement({ n: 6, start: "2026-03-09", end: END, frequency: "weekly" }),
  toPayLineStatement({ run: 6, employeeId: HELPER_ID }),
];

const CAPITALS = [
  `insert into public.employees
    select (jsonb_populate_record(e, '{"id":"${CAPS_ID}","username":"capitals"}'::jsonb)).* from public.employees e where e.id = '${WASHER_ID}'`,
  toPlan({ n: 1, employeeId: CAPS_ID, baseRate: 1300 }),
  DRAFT_RUN,
  toPayLineStatement({ run: 2, employeeId: CAPS_ID }),
];

const toAlone = (employeeId: string, baseRate: number) => [
  toPlan({ n: 1, employeeId, rateBasis: "per_period", baseRate }),
  DRAFT_RUN,
  toPayLineStatement({ run: 2, employeeId }),
];

const BELOW_ZERO = [...toAlone(WASHER_ID, 10_000), toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 900 })];

const LARGE_GROSS = [
  toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 2_000_000_000, deductionCapPct: 50 }),
  toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 900_000_000 }),
  DRAFT_RUN,
  toPayLineStatement({ run: 2, employeeId: WASHER_ID }),
];

const toWithAdjustment = (amount: number) => [...toAlone(WASHER_ID, 1000), toPayAdjustmentStatement({ n: 1, run: 2, employeeId: WASHER_ID, amount })];

const LARGE_DEDUCTION = toWithAdjustment(-2_000_000_000);
const LARGE_BONUS = toWithAdjustment(2_000_000_000);

const ONE_TIME = [7, 6].map((n) => toPayAdjustmentStatement({ n, run: 2, employeeId: RIDER_ID, amount: n * 11, createdAt: "2026-03-07T00:00:00.000Z" }));

const toAdd = (employeeId: TJson, amount: TJson, reason: TJson = "Hazard pay"): TJsonObject => ({ employeeId, amount, reason });

const toAddCase = (name: string, body: TJson, { id = toPayRunId(2), setup = DRAFT, ...options }: TWriteOptions = {}) =>
  toCase(name, { id, body }, { ...options, setup });

const ADD_BODY = toAdd(RIDER_ID, 1300);

const ADD_ACCESS = toMemberAccessCases({
  permission: "payroll.manage",
  call: (name, { actor, setup = [] }) => toAddCase(name, ADD_BODY, { actor, setup: [...DRAFT, ...setup] }),
});

const ADD_CASES = [
  toAddCase("a bonus on a full line with the reason trimmed", toAdd(RIDER_ID, 1300, "  Hazard pay  ")),
  toAddCase("a deduction on the line of the cashier", toAdd(CASHIER_ID, -600, "Uniform")),
  toAddCase("an amount of zero", toAdd(RIDER_ID, 0)),
  toAddCase("a deduction that takes the net below zero", toAdd(WASHER_ID, -65_000), { setup: BELOW_ZERO }),
  toAddCase("a gross above the int limit", toAdd(WASHER_ID, 500_000_000), { setup: LARGE_GROSS }),
  toAddCase("the highest amount beside a large deduction", toAdd(WASHER_ID, MAX_INT), { setup: LARGE_DEDUCTION }),
  toAddCase("one above the highest amount", toAdd(WASHER_ID, MAX_INT + 1), { setup: LARGE_DEDUCTION }),
  toAddCase("the lowest amount beside a large bonus", toAdd(WASHER_ID, MIN_INT), { setup: LARGE_BONUS }),
  toAddCase("one below the lowest amount", toAdd(WASHER_ID, MIN_INT - 1), { setup: LARGE_BONUS }),
  toAddCase("a reason of 255 emoji", toAdd(RIDER_ID, 1300, "😀".repeat(255))),
  toAddCase("a reason of 256 emoji", toAdd(RIDER_ID, 1300, "😀".repeat(256))),
  toAddCase("a reason of only spaces", toAdd(RIDER_ID, 1300, "   ")),
  toAddCase("a reason that is a number", toAdd(RIDER_ID, 1300, 5)),
  toAddCase("an amount that is a text", toAdd(RIDER_ID, "1300")),
  toAddCase("an amount with a fraction", toAdd(RIDER_ID, 1.5)),
  toAddCase("an employee id that is not a uuid", toAdd("rider", 1300)),
  toAddCase("a bad employee id and a bad amount", toAdd(5, 1.5)),
  toAddCase("a bad employee id and a bad reason", toAdd("rider", 1300, " ")),
  toAddCase("a bad amount and a bad reason", toAdd(RIDER_ID, null, null)),
  ...BAD_BODIES.map(([name, body]) => toAddCase(name, body)),
  toAddCase("a null run id", ADD_BODY, { id: null }),
  toAddCase("a null run id and a null body", null, { id: null }),
  toAddCase("an unknown run", ADD_BODY, { id: UNKNOWN_RUN_ID }),
  toAddCase("an unknown run and a bad body", {}, { id: UNKNOWN_RUN_ID }),
  toAddCase("a run id in capitals", ADD_BODY, { id: toPayRunId(2).toUpperCase() }),
  toAddCase("a finalized run", ADD_BODY, { setup: FINALIZED }),
  toAddCase("a finalized run and a bad body", {}, { setup: FINALIZED }),
  toAddCase("a finalized run and an employee without a line", toAdd(HELPER_ID, 1300), { setup: FINALIZED }),
  toAddCase("an employee with a line in another run only", toAdd(HELPER_ID, 1300), { setup: LINE_IN_ANOTHER_RUN }),
  toAddCase("a line without a pay plan", toAdd(HELPER_ID, 1300), { setup: LOST_PLAN }),
  toAddCase("without the cap setting", ADD_BODY, { setup: WITHOUT_THE_CAP }),
  toAddCase("changed days stay on the line", ADD_BODY, { setup: [...DRAFT, toChangedDays(RIDER_ID, 6)] }),
  toAddCase("a new adjustment after two with one time", ADD_BODY, { setup: [...DRAFT, ...ONE_TIME] }),
  toAddCase("an employee id in capitals", toAdd(CAPS_ID.toUpperCase(), 1300), { setup: CAPITALS }),
  ...ADD_ACCESS,
];

const toDays = (daysWorked: TJson): TJsonObject => ({ daysWorked });

const toDaysCase = (name: string, body: TJson, { id = toPayRunId(2), employeeId = RIDER_ID, setup = DRAFT, ...options }: TDaysOptions = {}) =>
  toCase(name, { id, employee_id: employeeId, body }, { ...options, setup });

const DAYS_ACCESS = toMemberAccessCases({
  permission: "payroll.manage",
  call: (name, { actor, setup = [] }) => toDaysCase(name, toDays(4), { actor, setup: [...DRAFT, ...setup] }),
});

const DAYS_CASES = [
  toDaysCase("changed days of a rider", toDays(4)),
  toDaysCase("no days", toDays(0)),
  toDaysCase("one day", toDays(1)),
  toDaysCase("more days than the period has", toDays(90)),
  toDaysCase("days of the cashier on a per period plan", toDays(3), { employeeId: CASHIER_ID }),
  toDaysCase("the highest number of days on a per period plan", toDays(MAX_INT), { employeeId: CASHIER_ID }),
  toDaysCase("one above the highest number of days", toDays(MAX_INT + 1), { employeeId: CASHIER_ID }),
  toDaysCase("half a day", toDays(1.5)),
  toDaysCase("a negative number of days", toDays(-1)),
  toDaysCase("null days", toDays(null)),
  toDaysCase("days as a text", toDays("4")),
  toDaysCase("a changed line changed again", toDays(4), { setup: [...DRAFT, toChangedDays(RIDER_ID, 6)] }),
  ...BAD_BODIES.map(([name, body]) => toDaysCase(name, body)),
  toDaysCase("a null run id", toDays(4), { id: null }),
  toDaysCase("a null employee id", toDays(4), { employeeId: null }),
  toDaysCase("a null run id and a null employee id", toDays(-1), { id: null, employeeId: null }),
  toDaysCase("a null run id and a bad body", toDays(-1), { id: null }),
  toDaysCase("a null employee id and a bad body", toDays(-1), { employeeId: null }),
  toDaysCase("an unknown run", toDays(4), { id: UNKNOWN_RUN_ID }),
  toDaysCase("an unknown run and a bad body", toDays(-1), { id: UNKNOWN_RUN_ID }),
  toDaysCase("a run id in capitals", toDays(4), { id: toPayRunId(2).toUpperCase() }),
  toDaysCase("a finalized run", toDays(4), { setup: FINALIZED }),
  toDaysCase("a finalized run and a bad body", toDays(-1), { setup: FINALIZED }),
  toDaysCase("a finalized run and an employee without a line", toDays(4), { employeeId: HELPER_ID, setup: FINALIZED }),
  toDaysCase("an employee with a line in another run only", toDays(4), { employeeId: HELPER_ID, setup: LINE_IN_ANOTHER_RUN }),
  toDaysCase("a line without a pay plan", toDays(4), { employeeId: HELPER_ID, setup: LOST_PLAN }),
  toDaysCase("without the cap setting", toDays(4), { setup: WITHOUT_THE_CAP }),
  toDaysCase("an employee id in capitals", toDays(4), { employeeId: CAPS_ID.toUpperCase(), setup: CAPITALS }),
  ...DAYS_ACCESS,
];

const RIDER_DEDUCTIONS: TDeductions = [
  { kind: "advance", amount: 2300, refId: toLoanId(1), note: "Advance" },
  { kind: "shortage", amount: 4900, refId: toShortageId(1), note: "Trip · 5 Mar" },
  { kind: "shortage", amount: 1234, refId: toShortageId(6), note: "Trip · 6 Mar" },
];

const toHeld = ({ run = DRAFT_RUN, extra = [] }: { run?: string; extra?: TDeductions } = {}) => [
  ...FULL,
  toShortageStatement({ n: 6, employeeId: RIDER_ID, cash: 1234, createdAt: "2026-03-06T03:00:00.000Z" }),
  run,
  toPayLineStatement({ run: 2, employeeId: RIDER_ID, deductions: [...RIDER_DEDUCTIONS, ...extra] }),
  toPayLineStatement({ run: 2, employeeId: CASHIER_ID, deductions: [{ kind: "shortage", amount: 50_000, refId: toShortageId(2), note: "Drawer · 9 Mar" }] }),
  toPayLineStatement({ run: 2, employeeId: SECOND_RIDER_ID }),
  ...ADJUSTMENTS,
];

const HELD = toHeld();

const toEntry = (n: number, { kind = "shortage", amount = 99 }: { kind?: "shortage" | "advance"; amount?: number } = {}): TDeductions => [
  { kind, amount, refId: toShortageId(n), note: "Earlier" },
];

const toRiderShortage = (setup: { excludedRun?: number; deductedRun?: number; isDismissed?: boolean } = {}) =>
  toShortageStatement({ n: 9, employeeId: RIDER_ID, cash: 777, createdAt: "2026-03-07T03:00:00.000Z", ...setup });

const WEEKLY_RUN = toPayRunStatement({ n: 6, start: "2026-03-09", end: END, frequency: "weekly" });
const EARLIER_RUN = toPastRun(5, "2026-01-01", "2026-01-31", "monthly");

const HELPER_SHORTAGE = toShortageStatement({ n: 7, employeeId: HELPER_ID, cash: 444 });

const toShortageCase = (
  name: string,
  { id = toPayRunId(2), shortageId = toShortageId(1), setup = HELD, body = { reason: REASON }, ...options }: TShortageOptions & { body?: TJson } = {}
) => toCase(name, { id, shortage_id: shortageId, body }, { ...options, setup });

const toNinthCase = (name: string, setup: readonly string[]) => toShortageCase(name, { shortageId: toShortageId(9), setup });

const SHORTAGE_ACCESS = toMemberAccessCases({
  permission: "payroll.manage",
  call: (name, { actor, setup = [] }) => toShortageCase(name, { actor, setup: [...HELD, ...setup] }),
});

const SHORTAGE_BODIES: readonly (readonly [string, TJson])[] = [
  ...BAD_BODIES,
  ["an empty reason", { reason: "" }],
  ["a reason of only spaces", { reason: "   " }],
  ["a reason that is a number", { reason: 5 }],
  ["a reason of 255 emoji", { reason: "😀".repeat(255) }],
  ["a reason of 256 emoji", { reason: "😀".repeat(256) }],
];

const SHORTAGE_CASES = [
  toShortageCase("a shortage of the rider with the reason trimmed", { body: { reason: "  Disputed  " } }),
  toShortageCase("the shortage of the cashier", { shortageId: toShortageId(2) }),
  toShortageCase("a shortage id and a run id in capitals", { id: toPayRunId(2).toUpperCase(), shortageId: toShortageId(1).toUpperCase() }),
  toNinthCase("a shortage that took nothing", [...toHeld({ extra: toEntry(9, { amount: 0 }) }), toRiderShortage()]),
  toNinthCase("a shortage excluded from another draft and still held", [...toHeld({ extra: toEntry(9) }), WEEKLY_RUN, toRiderShortage({ excludedRun: 6 })]),
  toNinthCase("a dismissed shortage that the line still holds", [...toHeld({ extra: toEntry(9) }), toRiderShortage({ isDismissed: true })]),
  toNinthCase("a deducted shortage in the line", [...toHeld({ extra: toEntry(9) }), EARLIER_RUN, toRiderShortage({ deductedRun: 5 })]),
  toNinthCase("a deducted shortage that the line does not hold", [...HELD, EARLIER_RUN, toRiderShortage({ deductedRun: 5 })]),
  toShortageCase("an unknown shortage", { shortageId: toShortageId(999) }),
  toShortageCase("a shortage of somebody without a line", { shortageId: toShortageId(7), setup: [...HELD, HELPER_SHORTAGE] }),
  toNinthCase("a shortage made after the line was computed", [...HELD, toRiderShortage()]),
  toNinthCase("a dismissed shortage that was computed away", [...HELD, toRiderShortage({ isDismissed: true })]),
  toNinthCase("a shortage excluded from this run and computed away", [...HELD, toRiderShortage({ excludedRun: 2 })]),
  toNinthCase("a shortage that only the line of another run holds", [
    ...HELD,
    WEEKLY_RUN,
    toPayLineStatement({ run: 6, employeeId: RIDER_ID, deductions: toEntry(9) }),
    toRiderShortage(),
  ]),
  toNinthCase("a shortage id that the line holds as an advance", [...toHeld({ extra: toEntry(9, { kind: "advance" }) }), toRiderShortage()]),
  toNinthCase("a held shortage without a row", toHeld({ extra: toEntry(9) })),
  toShortageCase("a line without a pay plan", {
    shortageId: toShortageId(7),
    setup: [...HELD, HELPER_SHORTAGE, toPayLineStatement({ run: 2, employeeId: HELPER_ID, deductions: toEntry(7) })],
  }),
  toShortageCase("without the cap setting", { setup: [...HELD, "delete from public.settings where key = 'pay.deductionCapPct'"] }),
  toShortageCase("a finalized run", { setup: toHeld({ run: toPastRun(2, START, END) }) }),
  toShortageCase("a finalized run and an unknown shortage", { shortageId: toShortageId(999), setup: toHeld({ run: toPastRun(2, START, END) }) }),
  toShortageCase("a finalized run and a bad body", { body: {}, setup: toHeld({ run: toPastRun(2, START, END) }) }),
  toShortageCase("an unknown run", { id: UNKNOWN_RUN_ID }),
  toShortageCase("an unknown run and a bad body", { id: UNKNOWN_RUN_ID, body: {} }),
  toShortageCase("an unknown shortage and a bad body", { shortageId: toShortageId(999), body: {} }),
  toShortageCase("a null run id", { id: null }),
  toShortageCase("a null shortage id", { shortageId: null }),
  toShortageCase("a null run id and a null shortage id", { id: null, shortageId: null, body: {} }),
  toShortageCase("a null run id and a bad body", { id: null, body: {} }),
  toShortageCase("a null shortage id and a bad body", { shortageId: null, body: {} }),
  ...SHORTAGE_BODIES.map(([name, body]) => toShortageCase(name, { body })),
  ...SHORTAGE_ACCESS,
];

const PAYSLIP_LINES = [
  ...STORED_LINES,
  toPayLineStatement({ run: 2, employeeId: MULTI_ID, base: 7100, net: 7200 }),
  ...STORED_ADJUSTMENTS,
  toPayAdjustmentStatement({ n: 4, run: 2, employeeId: CASHIER_ID, amount: 900 }),
];

const MONTHLY_PAYSLIP = [
  toPastRun(3, "2026-01-01", "2026-01-31", "monthly"),
  toPayLineStatement({ run: 3, employeeId: RIDER_ID, base: 8100, net: 8300 }),
  toPayLineStatement({ run: 3, employeeId: WASHER_ID, base: 9100, net: 9300 }),
  toPayAdjustmentStatement({ n: 5, run: 3, employeeId: RIDER_ID, amount: 200 }),
];

const PAYSLIPS = [
  toPastRun(2, START, END),
  ...PAYSLIP_LINES,
  ...MONTHLY_PAYSLIP,
  `update public.pay_runs set finalized_at = '2026-03-20T05:06:07.089Z' where id = '${toPayRunId(2)}'`,
];

const DRAFT_PAYSLIPS = [DRAFT_RUN, ...PAYSLIP_LINES];

const toSlipCase = (name: string, { id = toPayRunId(2), setup = PAYSLIPS, actor = AS_RIDER, ...options }: TWriteOptions = {}) =>
  toCase(name, { run_id: id }, { ...options, setup, actor });

const PAYSLIP_CASES = [
  toSlipCase("the rider reads the own payslip"),
  toSlipCase("the cashier reads the own payslip", { actor: AS_CASHIER }),
  toSlipCase("an employee with two workspaces reads the own payslip", { actor: { actorId: MULTI_ID, workspace: "cashier" } }),
  toSlipCase("the payslip of a monthly run", { id: toPayRunId(3) }),
  toSlipCase("somebody without a line", { actor: { actorId: HELPER_ID, workspace: "staff" } }),
  toSlipCase("a line only in another run", { actor: { actorId: WASHER_ID, workspace: "staff" } }),
  toSlipCase("a draft with an own line", { setup: DRAFT_PAYSLIPS }),
  toSlipCase("a draft without an own line", { setup: DRAFT_PAYSLIPS, actor: { actorId: HELPER_ID, workspace: "staff" } }),
  toSlipCase("a finalized run without a time", {
    setup: [...PAYSLIPS, `update public.pay_runs set finalized_at = null where id = '${toPayRunId(2)}'`],
  }),
  toSlipCase("an unknown run", { id: UNKNOWN_RUN_ID }),
  toSlipCase("a null run id", { id: null }),
  toSlipCase("a run id in capitals", { id: toPayRunId(2).toUpperCase() }),
];

const toAddCall = (employeeId: string, amount: number): TRaceCall => toCall("add_pay_adjustment", { id: toPayRunId(2), body: toAdd(employeeId, amount) });

const toDaysCall = (days: number): TRaceCall => toCall("update_pay_line_days", { id: toPayRunId(2), employee_id: RIDER_ID, body: toDays(days) });

const toShortageCall = (fn: string, { run = 2, shortage = 1 }: { run?: number; shortage?: number } = {}) =>
  toCall(fn, { id: toPayRunId(run), shortage_id: toShortageId(shortage), body: { reason: `${REASON} in run ${run}` } });

const toExclude = (options?: { run?: number; shortage?: number }) => toShortageCall("exclude_pay_run_shortage", options);

const toDismiss = (options?: { run?: number; shortage?: number }) => toShortageCall("dismiss_pay_run_shortage", options);

const RACE_HELD = [
  ...CLEAR,
  ...HELD,
  WEEKLY_RUN,
  toPayLineStatement({ run: 6, employeeId: RIDER_ID, deductions: [{ kind: "shortage", amount: 4900, refId: toShortageId(1), note: "Trip · 5 Mar" }] }),
];

const toShortageRaces = (toWrite: typeof toExclude) => [
  { name: "waits for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toWrite() },
  { name: "waits for a recompute", setup: RACE_DRAFT, first: toRecompute(), second: toWrite() },
  { name: "the same write twice", setup: RACE_HELD, first: toWrite(), second: { ...toWrite(), now: LATER } },
  { name: "the same shortage in two drafts", setup: RACE_HELD, first: toWrite(), second: { ...toWrite({ run: 6 }), now: LATER } },
  { name: "waits for a finalize of the other draft that holds the shortage", setup: RACE_HELD, first: toFinalize(6), second: toWrite() },
];

export const payAdjustmentCases: TCasesByFunction = {
  add_pay_adjustment: {
    ...rpcContract.add_pay_adjustment,
    cases: ADD_CASES,
    races: [
      { name: "an add waits for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toAddCall(RIDER_ID, 1300) },
      { name: "an add waits for a recompute", setup: RACE_DRAFT, first: toRecompute(), second: toAddCall(RIDER_ID, 1300) },
      { name: "a finalize waits for an add", setup: RACE_DRAFT, first: toAddCall(RIDER_ID, 1300), second: toFinalize() },
      {
        name: "two adjustments for one person",
        setup: RACE_DRAFT,
        first: toAddCall(RIDER_ID, 1300),
        second: { ...toAddCall(RIDER_ID, -600), now: LATER },
      },
      { name: "changed days wait for an add", setup: RACE_DRAFT, first: toAddCall(RIDER_ID, 1300), second: toDaysCall(4) },
    ],
  },
  update_pay_line_days: {
    ...rpcContract.update_pay_line_days,
    cases: DAYS_CASES,
    races: [
      { name: "changed days wait for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toDaysCall(4) },
      { name: "changed days wait for a recompute", setup: RACE_DRAFT, first: toRecompute(), second: toDaysCall(4) },
      { name: "two changes of the days of one line", setup: RACE_DRAFT, first: toDaysCall(4), second: toDaysCall(5) },
    ],
  },
  exclude_pay_run_shortage: {
    ...rpcContract.exclude_pay_run_shortage,
    cases: SHORTAGE_CASES,
    races: toShortageRaces(toExclude),
  },
  dismiss_pay_run_shortage: {
    ...rpcContract.dismiss_pay_run_shortage,
    cases: SHORTAGE_CASES,
    races: [
      ...toShortageRaces(toDismiss),
      { name: "an exclusion and a dismissal in one line", setup: RACE_HELD, first: toExclude(), second: toDismiss({ shortage: 6 }) },
    ],
  },
  get_my_payslip: {
    ...rpcContract.get_my_payslip,
    cases: PAYSLIP_CASES,
    races: [
      {
        name: "a read does not wait for a finalize",
        setup: RACE_DRAFT,
        first: toFinalize(),
        second: { ...toCall("get_my_payslip", { run_id: toPayRunId(2) }), ...AS_RIDER },
      },
    ],
  },
};
