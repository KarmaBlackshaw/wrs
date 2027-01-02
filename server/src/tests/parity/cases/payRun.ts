import type { TPayFrequency } from "@wrs/contract/employee";
import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAbsenceStatement } from "./support/toAbsenceStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toDeliveryLineStatement } from "./support/toDeliveryLineStatement.ts";
import { toDeliveryStatement, type TDeliverySetup } from "./support/toDeliveryStatement.ts";
import { toInstallmentStatement } from "./support/toInstallmentStatement.ts";
import { toLoanId } from "./support/toLoanId.ts";
import { toLoanStatement, type TLoanSetup } from "./support/toLoanStatement.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPayAdjustmentStatement } from "./support/toPayAdjustmentStatement.ts";
import { toPayLineStatement, type TPayLineSetup } from "./support/toPayLineStatement.ts";
import { toPayPlanStatement, type TPayPlanSetup } from "./support/toPayPlanStatement.ts";
import { toPayRunId } from "./support/toPayRunId.ts";
import { toPayRunStatement } from "./support/toPayRunStatement.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";
import { toShortageId } from "./support/toShortageId.ts";
import { toShortageStatement } from "./support/toShortageStatement.ts";
import { toTripStatement } from "./support/toTripStatement.ts";

export type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };
type TPeriod = { frequency?: TPayFrequency; start?: string; end?: string };

export const NOW = "2026-04-15T04:00:00.000Z";
export const START = "2026-03-02";
export const END = "2026-03-16";

const ROUND_ID = "00000000-0000-4000-8000-000400000001";
const SLIM_ID = "00000000-0000-4000-8000-000400000002";
const BOTTLED_ID = "00000000-0000-4000-8000-000400000005";

export const UNKNOWN_RUN_ID = toPayRunId(999);

export const CLEAR = [
  "delete from public.pay_line_adjustments",
  "delete from public.pay_lines",
  "delete from public.pay_runs",
  "delete from public.shortages",
  "delete from public.installments",
  "delete from public.loans",
  "delete from public.absences",
  "delete from public.pay_plans",
  "update public.employees set hire_date = '2020-01-01'",
];

export const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup: [...CLEAR, ...setup],
  now,
  ...actor,
});

const toBody = ({ frequency = "semi_monthly", start = START, end = END }: TPeriod = {}) => ({ frequency, periodStart: start, periodEnd: end });

const toCreateCase = (name: string, setup: readonly string[], { frequency, start, end, ...options }: TPeriod & TCaseOptions = {}) =>
  toCase(name, { body: toBody({ frequency, start, end }) }, { ...options, setup });

const toRunCase = (name: string, setup: readonly string[], { id = toPayRunId(2), ...options }: TCaseOptions & { id?: string | null } = {}) =>
  toCase(name, { id }, { ...options, setup });

export const toPlan = (plan: TPayPlanSetup) => toPayPlanStatement({ frequency: "semi_monthly", effectiveFrom: "2025-01-01", restWeekday: 0, ...plan });

export const toHired = (employeeId: string, hireDate: string) => `update public.employees set hire_date = '${hireDate}' where id = '${employeeId}'`;

const toName = (employeeId: string, firstName: string, lastName: string) =>
  `update public.employees set first_name = '${firstName}', last_name = '${lastName}' where id = '${employeeId}'`;

const toInactive = (actorId: string) => toActiveStatement({ actorId, isActive: false });

const toGrantDrive = (employeeId: string) => toOverrideStatements({ employeeId, effect: "grant", codes: ["trips.drive"] });

const toRemoveDrive = (employeeId: string) => toOverrideStatements({ employeeId, effect: "remove", codes: ["trips.drive"] });

export const toSetting = (key: string, value: TJson, effectiveFrom = "2025-06-01T00:00:00.000Z") => toSettingStatement({ key, value, effectiveFrom });

export const toMissingSetting = (key: string) => `delete from public.settings where key = '${key}'`;

const toCreditDelivery = (delivery: Omit<TDeliverySetup, "trip">, trip: number) => toDeliveryStatement({ ...delivery, trip });

const toWalkInStatement = ({ n, customer, at, amount }: { n: number; customer: number; at: string; amount: number }) =>
  `insert into public.walk_in_sales (id, created_at, updated_at, drawer_session_id, customer_id, amount, payment_type)
    values ('00000000-0000-4000-a722-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '00000000-0000-4000-a723-000000000001',
      '${toCustomerId(customer)}', ${amount}, 'credit')`;

const toPaymentStatement = ({ n, at, amount, isVoided = false }: { n: number; at: string; amount: number; isVoided?: boolean }) =>
  `insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, voided_at)
    values ('00000000-0000-4000-a724-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${toCustomerId(1)}', ${amount}, '${OWNER_ID}', 'drawer',
      ${isVoided ? `'${SETUP_TIME}'` : "null"})`;

const toCreditAdjustmentStatement = ({ n, at, amount }: { n: number; at: string; amount: number }) =>
  `insert into public.credit_adjustments (id, created_at, updated_at, customer_id, amount, reason, created_by, seq) overriding system value
    values ('00000000-0000-4000-a725-${String(n).padStart(12, "0")}', '${at}', '${SETUP_TIME}', '${toCustomerId(1)}', ${amount}, 'Fix', '${OWNER_ID}',
      ${1000 + n})`;

export const toPastRun = (n: number, start: string, end: string, frequency?: TPayFrequency) =>
  toPayRunStatement({ n, start, end, frequency, status: "finalized" });

export const DRAFT_RUN = toPayRunStatement({ n: 2, start: START, end: END });

const FULL_PLANS = [
  toPlan({
    n: 1,
    employeeId: RIDER_ID,
    baseRate: 50_001,
    deductionCapPct: 29,
    quota: 2,
    incentivePerContainer: 700,
    ptoDaysOverride: 5,
  }),
  toPlan({ n: 2, employeeId: CASHIER_ID, rateBasis: "per_period", baseRate: 1_000_001, deductionCapPct: 12.75, ptoDaysOverride: 2 }),
  toPlan({ n: 3, employeeId: SECOND_RIDER_ID, rateBasis: "per_period", baseRate: 100_000, ptoDaysOverride: 5 }),
];

const FULL_LEAVE = [
  toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-03-10", to: "2026-03-10" }),
  toAbsenceStatement({ n: 2, employeeId: CASHIER_ID, from: "2026-03-02", to: "2026-03-06" }),
];

const FULL_TRIPS = [
  toTripStatement({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z" }),
  toTripStatement({ n: 2, loadedAt: "2026-03-04T02:00:00.000Z" }),
  toTripStatement({ n: 3, loadedAt: "2026-03-05T02:00:00.000Z" }),
  toTripStatement({ n: 4, loadedAt: "2026-03-06T02:00:00.000Z", status: "returned" }),
  toTripStatement({ n: 5, loadedAt: "2026-02-10T02:00:00.000Z" }),
  toTripStatement({ n: 6, loadedAt: "2026-02-11T02:00:00.000Z", riderId: SECOND_RIDER_ID }),
  toCreditDelivery({ n: 1, customer: 1, at: "2026-03-03T03:00:00.000Z", amount: 8500 }, 1),
  toCreditDelivery({ n: 2, customer: 2, at: "2026-03-04T03:00:00.000Z", amount: 300, type: "cash" }, 2),
  toCreditDelivery({ n: 3, customer: 2, at: "2026-03-05T03:00:00.000Z", amount: 400, type: "cash" }, 3),
  toCreditDelivery({ n: 4, customer: 2, at: "2026-03-05T04:00:00.000Z", amount: 999, isVoided: true }, 3),
  toCreditDelivery({ n: 5, customer: 3, at: "2026-02-10T03:00:00.000Z", amount: 500 }, 5),
  toCreditDelivery({ n: 6, customer: 4, at: "2026-02-11T03:00:00.000Z", amount: 1000 }, 6),
  toCreditDelivery({ n: 7, customer: 2, at: "2026-03-06T03:00:00.000Z", amount: 200, type: "cash" }, 4),
  toDeliveryLineStatement({ delivery: 1, productId: ROUND_ID, qty: 5 }),
  toDeliveryLineStatement({ delivery: 1, productId: BOTTLED_ID, qty: 7 }),
  toDeliveryLineStatement({ delivery: 2, productId: SLIM_ID, qty: 1 }),
  toDeliveryLineStatement({ delivery: 3, productId: ROUND_ID, qty: 3 }),
  toDeliveryLineStatement({ delivery: 3, productId: SLIM_ID, qty: 1 }),
  toDeliveryLineStatement({ delivery: 4, productId: ROUND_ID, qty: 9 }),
  toDeliveryLineStatement({ delivery: 7, productId: ROUND_ID, qty: 23 }),
];

const FULL_HISTORY = [
  toPastRun(1, "2026-02-01", "2026-02-15"),
  toPayLineStatement({ run: 1, employeeId: RIDER_ID, carriedOver: 1100, creditHeld: 2600, creditRecovered: 600 }),
  toPayLineStatement({ run: 1, employeeId: SECOND_RIDER_ID, creditHeld: 5200 }),
];

const FULL_DEBTS = [
  toLoanStatement({ n: 1, type: "advance", principal: 2300, ratePct: 0, method: null, termMonths: null, status: "released" }),
  toLoanStatement({ n: 2, principal: 21_000, status: "released" }),
  toInstallmentStatement({ loan: 1, seq: 1, due: "2026-03-10", principalPart: 2300, interestPart: 0 }),
  toInstallmentStatement({ loan: 2, seq: 1, due: "2026-02-15", principalPart: 1000, interestPart: 70, isPaid: true, payRunId: toPayRunId(1) }),
  toInstallmentStatement({ loan: 2, seq: 2, due: END, principalPart: 10_000, interestPart: 700 }),
  toInstallmentStatement({ loan: 2, seq: 3, due: "2026-03-17", principalPart: 10_000, interestPart: 600 }),
  toShortageStatement({ n: 1, employeeId: RIDER_ID, cash: 4900, createdAt: "2026-03-05T03:00:00.000Z" }),
  toShortageStatement({ n: 2, employeeId: CASHIER_ID, cash: 50_000, source: "drawer", createdAt: "2026-03-08T16:00:00.000Z" }),
];

export const FULL = [...FULL_PLANS, ...FULL_LEAVE, ...FULL_TRIPS, ...FULL_HISTORY, ...FULL_DEBTS];

const OLD_LINES = [RIDER_ID, CASHIER_ID, SECOND_RIDER_ID].map((employeeId) => toPayLineStatement({ run: 2, employeeId }));

export const ADJUSTMENTS = [
  toPayAdjustmentStatement({ n: 1, run: 2, employeeId: RIDER_ID, amount: -3000, createdAt: "2026-03-07T00:00:00.000Z" }),
  toPayAdjustmentStatement({ n: 2, run: 2, employeeId: RIDER_ID, amount: 300, createdAt: "2026-03-06T00:00:00.000Z" }),
  toPayAdjustmentStatement({ n: 3, run: 2, employeeId: CASHIER_ID, amount: 700 }),
];

export const DRAFT = [...FULL, DRAFT_RUN, ...OLD_LINES, ...ADJUSTMENTS];

export const toChangedDays = (employeeId: string, days: number) =>
  `update public.pay_lines set days_worked_override = ${days} where run_id = '${toPayRunId(2)}' and employee_id = '${employeeId}'`;

const FOUR_PLANS = [
  toPlan({ n: 1, employeeId: CASHIER_ID, frequency: "daily", baseRate: 111 }),
  toPlan({ n: 2, employeeId: HELPER_ID, frequency: "weekly", baseRate: 222 }),
  toPlan({ n: 3, employeeId: WASHER_ID, baseRate: 333 }),
  toPlan({ n: 4, employeeId: RIDER_ID, frequency: "monthly", rateBasis: "per_period", baseRate: 444 }),
];

const FREQUENCIES: readonly TPayFrequency[] = ["daily", "weekly", "semi_monthly", "monthly"];

const PLAN_CHANGE = [
  toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 70_000, effectiveTo: "2026-03-08" }),
  toPlan({ n: 2, employeeId: WASHER_ID, baseRate: 1300, effectiveFrom: "2026-03-09", restWeekday: 1 }),
  toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-03-08", to: "2026-03-09" }),
];

const CHANGE_TO_PER_PERIOD = [
  toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1300, restWeekday: 3, effectiveTo: "2026-03-08" }),
  toPlan({
    n: 2,
    employeeId: WASHER_ID,
    rateBasis: "per_period",
    baseRate: 130_000,
    deductionCapPct: 100,
    ptoDaysOverride: 0,
    effectiveFrom: "2026-03-09",
  }),
  toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-03-10", to: "2026-03-11" }),
];

const AROUND_THE_LAST_DAY = [
  toPlan({ n: 1, employeeId: CASHIER_ID, baseRate: 101, effectiveTo: "2026-03-15" }),
  toPlan({ n: 2, employeeId: WASHER_ID, baseRate: 202, effectiveTo: END }),
  toPlan({ n: 3, employeeId: HELPER_ID, baseRate: 303, effectiveFrom: END }),
  toPlan({ n: 4, employeeId: RIDER_ID, baseRate: 404, effectiveFrom: "2026-03-17" }),
];

const TWO_PLANS = [
  toPlan({ n: 1, employeeId: CASHIER_ID, rateBasis: "per_period", baseRate: 61_000 }),
  toPlan({ n: 2, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 62_000 }),
];

const HIRED_INSIDE = [
  toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1300, ptoDaysOverride: 5 }),
  toHired(WASHER_ID, "2026-03-10"),
  toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-03-09", to: "2026-03-14" }),
];

const PLAN_CASES = [
  ...FREQUENCIES.map((frequency) => toCreateCase(`only the ${frequency} plan is paid`, FOUR_PLANS, { frequency, start: "2026-03-02", end: "2026-03-08" })),
  toCreateCase("a plan that changes inside the period", PLAN_CHANGE),
  toCreateCase("a per day plan that changes to a per period plan", CHANGE_TO_PER_PERIOD),
  toCreateCase("plans that end or start around the last day", AROUND_THE_LAST_DAY),
  toCreateCase("an inactive employee gets no line", [...TWO_PLANS, toInactive(WASHER_ID)]),
  toCreateCase("somebody hired inside the period", HIRED_INSIDE),
  toCreateCase("nobody has a plan", []),
];

const INACTIVE_WITH_LINE = [...TWO_PLANS, DRAFT_RUN, toPayLineStatement({ run: 2, employeeId: WASHER_ID }), toInactive(WASHER_ID)];

const SETTING_WASHER = [
  toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 1_000_000 }),
  toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 900_000 }),
];

const toSettingCase = (name: string, ...setup: string[]) => toCreateCase(name, [...SETTING_WASHER, ...setup]);

const toCappedCase = (name: string, baseRate: number, capPct: number) =>
  toCreateCase(name, [
    toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate }),
    toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 900_000 }),
    toMissingSetting("pay.deductionCapPct"),
    toSetting("pay.deductionCapPct", capPct),
  ]);

const ALL_SETTINGS = ["pay.deductionCapPct", "pto.daysPerYear", "rider.dailyQuota", "rider.incentivePerContainer"];

const OWN_VALUES = toPlan({
  n: 1,
  employeeId: WASHER_ID,
  rateBasis: "per_period",
  baseRate: 1_000_000,
  deductionCapPct: 20,
  quota: 1,
  incentivePerContainer: 1,
  ptoDaysOverride: 1,
});

const SETTING_CASES = [
  toSettingCase("a cap set 1 ms before the end of the last day", toSetting("pay.deductionCapPct", 41, "2026-03-16T15:59:59.998Z")),
  toSettingCase("a cap set at the end of the last day", toSetting("pay.deductionCapPct", 42, "2026-03-16T15:59:59.999Z")),
  toSettingCase("a cap set 1 ms after the end of the last day", toSetting("pay.deductionCapPct", 43, "2026-03-16T16:00:00.000Z")),
  ...ALL_SETTINGS.map((key) => toSettingCase(`without the setting ${key}`, toMissingSetting(key))),
  toSettingCase("all four settings missing", ...ALL_SETTINGS.map(toMissingSetting)),
  toSettingCase("the PTO and rider settings missing", ...ALL_SETTINGS.slice(1).map(toMissingSetting)),
  toSettingCase("the two rider settings missing", ...ALL_SETTINGS.slice(2).map(toMissingSetting)),
  toCreateCase("a plan with its own values needs no PTO or rider setting", [OWN_VALUES, ...ALL_SETTINGS.slice(1).map(toMissingSetting)]),
  toCreateCase("a plan cap still needs the cap setting", [OWN_VALUES, toMissingSetting("pay.deductionCapPct")]),
  toCappedCase("a cap of 1.005 on 20000", 20_000, 1.005),
  toCappedCase("a cap of 1.005 on 100", 100, 1.005),
  toCappedCase("a cap of 33.3 on 200000", 200_000, 33.3),
  toCappedCase("a cap of 29 on 10001", 10_001, 29),
  toCappedCase("a cap of zero", 50_000, 0),
  toCreateCase("a plan cap of 29.35", [
    toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 200_003, deductionCapPct: 29.35 }),
    toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 900_000 }),
  ]),
];

const toUnpaidCase = (name: string, { baseRate, end }: { baseRate: number; end: string }) =>
  toCreateCase(
    name,
    [
      toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate, deductionCapPct: 100, ptoDaysOverride: 0 }),
      toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: START, to: START }),
    ],
    { end }
  );

const DRIVER = toPlan({ n: 1, employeeId: RIDER_ID, baseRate: 1000, quota: 2, incentivePerContainer: 100, deductionCapPct: 100, ptoDaysOverride: 5 });

const toLoad = ({ n, loadedAt, qty, riderId }: { n: number; loadedAt: string; qty: number; riderId?: string }) => [
  toTripStatement({ n, loadedAt, riderId }),
  toCreditDelivery({ n, customer: n, at: loadedAt, amount: 100 * n, type: "cash" }, n),
  toDeliveryLineStatement({ delivery: n, productId: ROUND_ID, qty }),
];

const EDGES = [
  ...toLoad({ n: 1, loadedAt: "2026-03-01T15:59:59.999Z", qty: 11 }),
  ...toLoad({ n: 2, loadedAt: "2026-03-01T16:00:00.000Z", qty: 13 }),
  ...toLoad({ n: 3, loadedAt: "2026-03-16T15:59:59.999Z", qty: 17 }),
  ...toLoad({ n: 4, loadedAt: "2026-03-16T16:00:00.000Z", qty: 19 }),
];

const SAME_DAY = [
  ...toLoad({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", qty: 3 }),
  ...toLoad({ n: 2, loadedAt: "2026-03-03T15:59:59.999Z", qty: 4 }),
  ...toLoad({ n: 3, loadedAt: "2026-03-03T16:00:00.000Z", qty: 1 }),
];

const LEFT_OUT = [
  toTripStatement({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", status: "open" }),
  toTripStatement({ n: 2, loadedAt: "2026-03-04T02:00:00.000Z", status: "returning" }),
  toTripStatement({ n: 3, loadedAt: "2026-03-05T02:00:00.000Z", status: "returned" }),
  toTripStatement({ n: 4, loadedAt: "2026-03-06T02:00:00.000Z" }),
  toTripStatement({ n: 5, loadedAt: "2026-03-07T02:00:00.000Z" }),
  ...toLoad({ n: 6, loadedAt: "2026-03-09T02:00:00.000Z", qty: 2 }),
  ...toLoad({ n: 7, loadedAt: "2026-03-10T02:00:00.000Z", qty: 29, riderId: SECOND_RIDER_ID }),
  ...[1, 2, 3].flatMap((n) => [
    toCreditDelivery({ n, customer: n, at: "2026-03-03T03:00:00.000Z" }, n),
    toDeliveryLineStatement({ delivery: n, productId: ROUND_ID, qty: 30 + n }),
  ]),
  toCreditDelivery({ n: 4, customer: 4, at: "2026-03-06T03:00:00.000Z", isVoided: true }, 4),
  toDeliveryLineStatement({ delivery: 4, productId: ROUND_ID, qty: 41 }),
  toCreditDelivery({ n: 5, customer: 5, at: "2026-03-07T03:00:00.000Z", type: "cash" }, 5),
  toDeliveryLineStatement({ delivery: 5, productId: BOTTLED_ID, qty: 43 }),
];

const LEAVE_PLAN = toPlan({
  n: 1,
  employeeId: WASHER_ID,
  baseRate: 1300,
  deductionCapPct: 100,
  ptoDaysOverride: 10,
});

const toLeave = (from: string, to: string, n = 1) => toAbsenceStatement({ n, employeeId: WASHER_ID, from, to });

const NEW_YEAR = { frequency: "weekly", start: "2025-12-29", end: "2026-01-04" } as const;

const toYearPlan = (setup: Partial<TPayPlanSetup> = {}) => toPlan({ n: 1, employeeId: WASHER_ID, frequency: "weekly", baseRate: 1300, ...setup });

const YEAR_LEAVE = toLeave("2025-12-29", "2026-01-03");

const YEAR_SETTINGS = [toSetting("pto.daysPerYear", 1, "2025-06-01T00:00:00.000Z"), toSetting("pto.daysPerYear", 2, "2026-01-01T00:00:00.000Z")];

const toYearCase = (name: string, setup: readonly string[], options: TCaseOptions = {}) =>
  toCreateCase(name, [YEAR_LEAVE, ...setup], { ...NEW_YEAR, ...options });

const PLAN_OF_TODAY = [
  toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1300, ptoDaysOverride: 1, effectiveTo: "2026-03-31" }),
  toPlan({ n: 2, employeeId: WASHER_ID, baseRate: 9999, ptoDaysOverride: 7, effectiveFrom: "2026-04-01" }),
  toLeave("2026-03-02", "2026-03-11"),
];

const DAY_CASES = [
  toCreateCase("trips around midnight in Manila on both edges", [DRIVER, ...EDGES]),
  toCreateCase("two trips on one Manila day and one just after", [
    toPlan({ n: 1, employeeId: RIDER_ID, baseRate: 1000, quota: 5, incentivePerContainer: 100 }),
    ...SAME_DAY,
  ]),
  toCreateCase("trips, deliveries and products that do not count", [DRIVER, ...LEFT_OUT]),
  toCreateCase("delivered equal to the quota", [DRIVER, ...toLoad({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", qty: 2 })]),
  toCreateCase("29 February of a leap year", [toYearPlan()], { frequency: "weekly", start: "2028-02-28", end: "2028-03-01" }),
  toCreateCase("leave over a rest day", [toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1300, ptoDaysOverride: 1 }), toLeave("2026-03-07", "2026-03-09")]),
  toCreateCase("leave that starts before and ends after the period", [LEAVE_PLAN, toLeave("2026-02-20", "2026-03-25")]),
  toCreateCase("allowance used earlier in the year", [LEAVE_PLAN, toLeave("2026-01-05", "2026-01-13"), toLeave("2026-03-03", "2026-03-05", 2)]),
  toYearCase("leave over New Year with an allowance for each year", [toYearPlan(), ...YEAR_SETTINGS]),
  toYearCase("two years with different allowances from the plans", [
    toYearPlan({ ptoDaysOverride: 3, effectiveTo: "2025-12-31" }),
    toYearPlan({ n: 2, ptoDaysOverride: 1, effectiveFrom: "2026-01-01" }),
  ]),
  toYearCase("hired in the second year", [toYearPlan({ ptoDaysOverride: 5 }), toHired(WASHER_ID, "2026-01-02")]),
  toYearCase("an allowance of 7.5 days", [toYearPlan(), toSetting("pto.daysPerYear", 7.5, "2025-06-01T00:00:00.000Z")]),
  toYearCase("a PTO setting at the start of the last day of the past year", [
    toYearPlan(),
    toSetting("pto.daysPerYear", 2, "2025-06-01T00:00:00.000Z"),
    toSetting("pto.daysPerYear", 3, "2025-12-30T16:00:00.000Z"),
    toSetting("pto.daysPerYear", 0, "2026-01-01T00:00:00.000Z"),
  ]),
  toYearCase("a PTO setting 1 ms after the start of the last day of the past year", [
    toYearPlan(),
    toSetting("pto.daysPerYear", 2, "2025-06-01T00:00:00.000Z"),
    toSetting("pto.daysPerYear", 3, "2025-12-30T16:00:00.001Z"),
    toSetting("pto.daysPerYear", 0, "2026-01-01T00:00:00.000Z"),
  ]),
  toCreateCase("a PTO setting of this year that starts now", [toYearPlan(), toLeave("2026-03-02", "2026-03-10"), toSetting("pto.daysPerYear", 8, NOW)], {
    frequency: "weekly",
    end: "2026-03-08",
  }),
  toCreateCase(
    "a PTO setting of this year that starts a millisecond later",
    [toYearPlan(), toLeave("2026-03-02", "2026-03-10"), toSetting("pto.daysPerYear", 8, "2026-04-15T04:00:00.001Z")],
    { frequency: "weekly", end: "2026-03-08" }
  ),
  toCreateCase("the PTO days of the plan of today", PLAN_OF_TODAY),
  toCreateCase("the PTO days before the later plan starts", PLAN_OF_TODAY, { now: "2026-03-20T04:00:00.000Z" }),
  toUnpaidCase("a day rate of 2.5 rounds up", { baseRate: 5, end: "2026-03-03" }),
  toUnpaidCase("a day rate of 1.33 rounds down", { baseRate: 4, end: "2026-03-04" }),
  toUnpaidCase("a day rate of 3.5 rounds up", { baseRate: 7, end: "2026-03-03" }),
  toCreateCase(
    "a period without working days",
    [
      toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 900, ptoDaysOverride: 0 }),
      toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-03-08", to: "2026-03-08" }),
    ],
    { start: "2026-03-08", end: "2026-03-08" }
  ),
];

const DEBTOR = toPlan({ n: 1, employeeId: WASHER_ID, rateBasis: "per_period", baseRate: 1_000_000, deductionCapPct: 100 });

const toDebtCase = (name: string, setup: readonly string[]) => toCreateCase(name, [DEBTOR, ...setup]);

const toCarry = (run: number, carriedOver: number) => toPayLineStatement({ run, employeeId: WASHER_ID, carriedOver });

const toDueLoan = (n: number, setup: Pick<TLoanSetup, "type" | "status"> = {}) => toLoanStatement({ n, employeeId: WASHER_ID, status: "released", ...setup });

const toPart = ({ loan, seq, due, amount, isPaid }: { loan: number; seq: number; due: string; amount: number; isPaid?: boolean }) =>
  toInstallmentStatement({ loan, seq, due, principalPart: amount, interestPart: seq, isPaid });

const DUE_PARTS = [
  toDueLoan(2),
  toDueLoan(3),
  toDueLoan(4, { type: "advance" }),
  toPart({ loan: 3, seq: 1, due: "2026-03-01", amount: 30 }),
  toPart({ loan: 2, seq: 3, due: "2026-03-01", amount: 20 }),
  toPart({ loan: 2, seq: 2, due: "2026-03-01", amount: 10 }),
  toPart({ loan: 2, seq: 1, due: "2026-01-01", amount: 40, isPaid: true }),
  toPart({ loan: 2, seq: 4, due: END, amount: 50 }),
  toPart({ loan: 2, seq: 5, due: "2026-03-17", amount: 60 }),
  toPart({ loan: 4, seq: 1, due: END, amount: 70 }),
];

const NOT_RELEASED = (["requested", "approved", "rejected", "paid"] as const).flatMap((status, index) => [
  toDueLoan(index + 2, { status }),
  toPart({ loan: index + 2, seq: 1, due: START, amount: 500 * (index + 1) }),
]);

const SHORTAGE_KINDS = [
  toPayRunStatement({ n: 3, start: "2026-01-01", end: "2026-01-31", status: "finalized", frequency: "monthly" }),
  toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 11 }),
  toShortageStatement({ n: 2, employeeId: WASHER_ID, cash: 13, isDismissed: true }),
  toShortageStatement({ n: 3, employeeId: WASHER_ID, cash: 17, deductedRun: 3 }),
  toShortageStatement({ n: 4, employeeId: WASHER_ID, cash: 19, excludedRun: 3 }),
  toShortageStatement({ n: 5, employeeId: CASHIER_ID, cash: 23 }),
];

const SHORTAGE_ORDER = [
  toShortageStatement({ n: 3, employeeId: WASHER_ID, cash: 31, createdAt: "2026-02-01T00:00:00.000Z" }),
  toShortageStatement({ n: 2, employeeId: WASHER_ID, cash: 29, createdAt: "2026-02-01T00:00:00.000Z" }),
  toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 37, createdAt: "2026-02-02T00:00:00.000Z" }),
];

const EVERY_MONTH = Array.from({ length: 12 }, (_, index) =>
  toShortageStatement({
    n: index + 1,
    employeeId: WASHER_ID,
    cash: 101 + index,
    createdAt: `2025-${String(index + 1).padStart(2, "0")}-09T04:00:00.000Z`,
  })
);

const DEBT_CASES = [
  toDebtCase("a carry over of zero after an older one above zero", [
    toPastRun(3, "2026-01-01", "2026-01-15"),
    toPastRun(4, "2026-02-01", "2026-02-15"),
    toCarry(3, 700),
    toCarry(4, 0),
  ]),
  toDebtCase("the carry over of the latest of two finalized runs", [
    toPastRun(4, "2026-01-01", "2026-01-15"),
    toPastRun(3, "2026-02-01", "2026-02-15"),
    toCarry(4, 999),
    toCarry(3, 1100),
  ]),
  toDebtCase("the carry over of two runs with one end day", [
    toPastRun(3, "2026-02-01", "2026-02-28", "monthly"),
    toPastRun(4, "2026-02-16", "2026-02-28"),
    toCarry(3, 801),
    toCarry(4, 802),
  ]),
  toDebtCase("no carry over from a draft or from a run that ends on the first day", [
    toPayRunStatement({ n: 3, start: "2026-02-16", end: "2026-02-28", frequency: "monthly" }),
    toPastRun(4, "2026-02-16", START, "weekly"),
    toPastRun(5, "2026-02-01", "2026-02-15"),
    toCarry(3, 5000),
    toCarry(4, 6000),
    toCarry(5, 300),
  ]),
  toDebtCase("a carry over from the day before the period", [toPastRun(3, "2026-02-16", "2026-03-01"), toCarry(3, 450)]),
  toDebtCase("a carry over of another employee", [
    toPastRun(3, "2026-02-01", "2026-02-15"),
    toPayLineStatement({ run: 3, employeeId: CASHIER_ID, carriedOver: 900 }),
  ]),
  toDebtCase("installments by due day, loan and number, advances first", DUE_PARTS),
  toDebtCase("loans that are not released", NOT_RELEASED),
  toDebtCase("a loan of another employee", [
    toLoanStatement({ n: 1, employeeId: CASHIER_ID, status: "released" }),
    toPart({ loan: 1, seq: 1, due: START, amount: 900 }),
  ]),
  toDebtCase("open, dismissed, deducted and excluded shortages", SHORTAGE_KINDS),
  toDebtCase("shortages with one time", SHORTAGE_ORDER),
  toDebtCase("a shortage from every month", EVERY_MONTH),
  toDebtCase("a shortage just after midnight in Manila", [
    toShortageStatement({ n: 1, employeeId: WASHER_ID, cash: 8, source: "drawer", createdAt: "2025-09-30T16:00:00.000Z" }),
    toShortageStatement({ n: 2, employeeId: WASHER_ID, cash: 9, createdAt: "2025-09-30T15:59:59.999Z" }),
  ]),
  toCreateCase("room that ends inside the second debt", [
    ...FULL_PLANS.slice(1),
    toPlan({ n: 1, employeeId: RIDER_ID, baseRate: 1000, deductionCapPct: 100, ptoDaysOverride: 5 }),
    ...FULL_TRIPS,
    ...FULL_HISTORY,
    ...FULL_DEBTS,
  ]),
];

const CREDIT_RIDER = toPlan({ n: 1, employeeId: RIDER_ID, rateBasis: "per_period", baseRate: 500_000, deductionCapPct: 100 });

const CREDIT_BASE = [
  CREDIT_RIDER,
  toTripStatement({ n: 1, loadedAt: "2026-02-10T02:00:00.000Z" }),
  toTripStatement({ n: 2, loadedAt: "2026-03-03T02:00:00.000Z" }),
  toCreditDelivery({ n: 1, customer: 1, at: "2026-02-10T03:00:00.000Z", amount: 3000 }, 1),
  toCreditDelivery({ n: 2, customer: 1, at: "2026-03-03T03:00:00.000Z", amount: 5000 }, 2),
];

const toCreditCase = (name: string, ...setup: string[]) => toCreateCase(name, [...CREDIT_BASE, ...setup]);

const toApplied = (creditHeld: number, creditRecovered = 0) => [
  toPastRun(3, "2026-01-01", "2026-01-15"),
  toPayLineStatement({ run: 3, employeeId: RIDER_ID, creditHeld, creditRecovered }),
];

const toDeliveryAt = (n: number, at: string, amount: number) => toCreditDelivery({ n, customer: 1, at, amount }, 2);

const CREDIT_CASES = [
  toCreditCase(
    "payments before and after the end of the period",
    toPaymentStatement({ n: 1, at: "2026-03-16T15:59:59.999Z", amount: 1000 }),
    toPaymentStatement({ n: 2, at: "2026-03-16T16:00:00.000Z", amount: 700 })
  ),
  toCreditCase("a voided payment", toPaymentStatement({ n: 1, at: "2026-03-04T00:00:00.000Z", amount: 900, isVoided: true })),
  toCreditCase(
    "deliveries at the end of the period and 1 ms later",
    toDeliveryAt(3, "2026-03-16T15:59:59.999Z", 400),
    toDeliveryAt(4, "2026-03-16T16:00:00.000Z", 600)
  ),
  toCreditCase(
    "credit given from the start of the period",
    toDeliveryAt(3, "2026-03-01T15:59:59.999Z", 410),
    toDeliveryAt(4, "2026-03-01T16:00:00.000Z", 620),
    ...toApplied(20_000)
  ),
  toCreditCase("credit held by finalized runs is taken off", ...toApplied(2000, 500)),
  toCreditCase(
    "credit held by a draft is not taken off",
    toPayRunStatement({ n: 3, start: "2026-01-01", end: "2026-01-15", frequency: "monthly" }),
    toPayLineStatement({ run: 3, employeeId: RIDER_ID, creditHeld: 3333 })
  ),
  toCreditCase("credit already held equal to the debt", ...toApplied(8000)),
  toCreditCase("credit held above the debt is paid back", ...toApplied(11_111)),
  toCreditCase(
    "credit paid back and recovered after a payment",
    ...toApplied(1000),
    toPaymentStatement({ n: 1, at: "2026-03-04T00:00:00.000Z", amount: 6000 })
  ),
  toCreditCase(
    "the credit of another rider",
    toTripStatement({ n: 3, loadedAt: "2026-03-04T02:00:00.000Z", riderId: SECOND_RIDER_ID }),
    toCreditDelivery({ n: 3, customer: 1, at: "2026-02-01T03:00:00.000Z", amount: 2000 }, 3),
    toPaymentStatement({ n: 1, at: "2026-03-04T00:00:00.000Z", amount: 2500 })
  ),
  toCreditCase(
    "a payment goes to an older walk in sale first",
    toWalkInStatement({ n: 1, customer: 1, at: "2026-02-01T00:00:00.000Z", amount: 2000 }),
    toPaymentStatement({ n: 1, at: "2026-03-04T00:00:00.000Z", amount: 2500 })
  ),
  toCreditCase(
    "a payment goes to an older raising adjustment first",
    toCreditAdjustmentStatement({ n: 1, at: "2026-02-01T00:00:00.000Z", amount: 1500 }),
    toPaymentStatement({ n: 1, at: "2026-03-04T00:00:00.000Z", amount: 2500 })
  ),
  toCreditCase(
    "lowering adjustments before and after the end of the period",
    toCreditAdjustmentStatement({ n: 1, at: "2026-03-16T15:59:59.999Z", amount: -1200 }),
    toCreditAdjustmentStatement({ n: 2, at: "2026-03-16T16:00:00.000Z", amount: -300 })
  ),
  toCreditCase("a voided credit delivery", toCreditDelivery({ n: 3, customer: 1, at: "2026-03-05T03:00:00.000Z", amount: 777, isVoided: true }, 2)),
  toCreateCase("credit above the room", [
    toPlan({ n: 1, employeeId: RIDER_ID, rateBasis: "per_period", baseRate: 10_000, deductionCapPct: 30 }),
    ...CREDIT_BASE.slice(1),
  ]),
  toCreateCase("a rider without trips.drive pays no credit", [...CREDIT_BASE, ...toRemoveDrive(RIDER_ID), ...toApplied(20_000)]),
];

const WASHER_DRIVER = [
  toPlan({ n: 1, employeeId: WASHER_ID, baseRate: 1000, quota: 2, incentivePerContainer: 100 }),
  toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-03-10", to: "2026-03-11" }),
  ...toLoad({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", qty: 9, riderId: WASHER_ID }),
];

const RIDER_RULE_CASES = [
  toCreateCase("a washer with trips.drive is paid for trip days", [...WASHER_DRIVER, ...toGrantDrive(WASHER_ID)]),
  toCreateCase("a washer without trips.drive is paid for working days", WASHER_DRIVER),
  toCreateCase("a rider without trips.drive is paid for working days", [
    toPlan({ n: 1, employeeId: RIDER_ID, baseRate: 1000, quota: 2, incentivePerContainer: 100 }),
    ...toRemoveDrive(RIDER_ID),
    ...toLoad({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", qty: 9 }),
  ]),
  toCreateCase("a cashier with an override is paid for trip days", [
    toPlan({ n: 1, employeeId: MULTI_ID, baseRate: 1000, quota: 2, incentivePerContainer: 100 }),
    ...toLoad({ n: 1, loadedAt: "2026-03-03T02:00:00.000Z", qty: 9, riderId: MULTI_ID }),
  ]),
];

const BODIES: readonly (readonly [string, TJson])[] = [
  ["a null body", null],
  ["a body that is a list", []],
  ["a body that is a text", "weekly"],
  ["an empty body", {}],
  ["no start", { frequency: "weekly", periodEnd: END }],
  ["no end", { frequency: "weekly", periodStart: START }],
  ["an unknown frequency and a bad start", { frequency: "yearly", periodStart: "soon", periodEnd: END }],
  ["a start that is not a date and a bad end", { frequency: "weekly", periodStart: "2026-02-30", periodEnd: 5 }],
  ["an end that is not a date", { frequency: "weekly", periodStart: START, periodEnd: "2026-13-01" }],
  ["a start with a time", { frequency: "weekly", periodStart: "2026-03-02T00:00:00Z", periodEnd: END }],
  ["a bad frequency and a start after the end", { frequency: 1, periodStart: END, periodEnd: START }],
];

const ARGUMENT_CASES = [
  ...BODIES.map(([name, body]) => toCase(name, { body })),
  toCreateCase("a start after the end", TWO_PLANS, { start: "2026-03-17", end: END }),
  toCreateCase("a start after the end that overlaps a run", [toPastRun(1, START, END)], { start: END, end: START }),
  toCreateCase("a period of one day", TWO_PLANS, { start: START, end: START }),
];

const EARLIER_RUN = [...TWO_PLANS, toPastRun(1, START, END)];

const toOverlapCase = (name: string, period: TPeriod, setup: readonly string[] = EARLIER_RUN) => toCreateCase(name, setup, period);

const OPEN_DRAFT = [...TWO_PLANS, toPayRunStatement({ n: 1, start: "2026-01-01", end: "2026-01-15" })];

const OVERLAP_CASES = [
  toOverlapCase("the same period", {}),
  toOverlapCase("a period that ends on the first day of a run", { start: "2026-02-16", end: START }),
  toOverlapCase("a period that starts on the last day of a run", { start: END, end: "2026-03-31" }),
  toOverlapCase("a period inside a run", { start: "2026-03-05", end: "2026-03-06" }),
  toOverlapCase("a period around a run", { start: "2026-03-01", end: "2026-03-31" }),
  toOverlapCase("the period right after a run", { start: "2026-03-17", end: "2026-03-31" }),
  toOverlapCase("the period right before a run", { start: "2026-02-15", end: "2026-03-01" }),
  toOverlapCase("another frequency over the same days", { frequency: "weekly" }),
  toOverlapCase("another draft that does not overlap", { start: "2026-03-17", end: "2026-03-31" }, OPEN_DRAFT),
  toOverlapCase("an overlap wins over an open draft", {}, [...EARLIER_RUN, toPayRunStatement({ n: 3, start: "2026-01-01", end: "2026-01-15" })]),
  toOverlapCase("an overlapping draft", {}, [...TWO_PLANS, toPayRunStatement({ n: 1, start: START, end: END })]),
];

const CREATE_ACCESS = toMemberAccessCases({
  permission: "payroll.manage",
  call: (name, { actor, setup = [] }) => toCreateCase(name, [...TWO_PLANS, ...setup], { actor }),
});

const CREATE_CASES = [
  toCreateCase("every part of a pay line", FULL),
  ...PLAN_CASES,
  ...SETTING_CASES,
  ...DAY_CASES,
  ...DEBT_CASES,
  ...CREDIT_CASES,
  ...RIDER_RULE_CASES,
  ...ARGUMENT_CASES,
  ...OVERLAP_CASES,
  ...CREATE_ACCESS,
];

const EXCLUDED = [
  ...DRAFT,
  toShortageStatement({ n: 3, employeeId: RIDER_ID, cash: 111, excludedRun: 2 }),
  toShortageStatement({ n: 4, employeeId: RIDER_ID, cash: 222, excludedRun: 1 }),
  toShortageStatement({ n: 5, employeeId: RIDER_ID, cash: 333, deductedRun: 1 }),
];

const CREDIT_OF_THIS_RUN = [...CREDIT_BASE, DRAFT_RUN, toPayLineStatement({ run: 2, employeeId: RIDER_ID, creditHeld: 9999 })];

const NO_LONGER_ELIGIBLE = [...DRAFT, toInactive(SECOND_RIDER_ID), `update public.pay_plans set frequency = 'weekly' where employee_id = '${CASHIER_ID}'`];

export const LOST_PLAN = [...TWO_PLANS, DRAFT_RUN, toPayLineStatement({ run: 2, employeeId: HELPER_ID })];

const EMPTY_RUN = [DRAFT_RUN];

export const WITHOUT_THE_CAP = [...DRAFT, toMissingSetting("pay.deductionCapPct")];

const FINALIZED_RUN = [toPastRun(2, START, END), toPayLineStatement({ run: 2, employeeId: WASHER_ID })];

const ID_CASES: readonly (readonly [string, string | null])[] = [
  ["an unknown run", UNKNOWN_RUN_ID],
  ["a null run id", null],
  ["a run id that is not a uuid", "run"],
];

const toIdCases = (setup: readonly string[]) => [
  ...ID_CASES.map(([name, id]) => toRunCase(name, setup, { id })),
  toRunCase("a run id in capitals", setup, { id: toPayRunId(2).toUpperCase() }),
];

const toRunAccessCases = (permission: string, setup: readonly string[]) =>
  toMemberAccessCases({ permission, call: (name, { actor, setup: grants = [] }) => toRunCase(name, [...setup, ...grants], { actor }) });

const RECOMPUTE_CASES = [
  toRunCase("every part of a pay line with adjustments", DRAFT),
  toRunCase("changed days stay", [...DRAFT, toChangedDays(RIDER_ID, 6)]),
  toRunCase("changed days of zero stay", [...DRAFT, toChangedDays(RIDER_ID, 0)]),
  toRunCase("changed days on a per period plan", [...DRAFT, toChangedDays(CASHIER_ID, 3)]),
  toRunCase("excluded and deducted shortages stay out", EXCLUDED),
  toRunCase("credit held by this run is not taken off", CREDIT_OF_THIS_RUN),
  toRunCase("a line of somebody no longer eligible stays", NO_LONGER_ELIGIBLE),
  toRunCase("a new employee is added", [...DRAFT, toPlan({ n: 4, employeeId: WASHER_ID, baseRate: 1700 })]),
  toRunCase("a line without a pay plan", LOST_PLAN),
  toRunCase("a run without lines or employees", EMPTY_RUN),
  toRunCase("a finalized run", FINALIZED_RUN),
  toRunCase("without the cap setting", WITHOUT_THE_CAP),
  toRunCase("the line of an inactive employee is computed again", INACTIVE_WITH_LINE),
  ...toIdCases(DRAFT),
  ...toRunAccessCases("payroll.manage", DRAFT),
];

const LOANS_AROUND = [
  toLoanStatement({ n: 5, employeeId: HELPER_ID, status: "released" }),
  toInstallmentStatement({ loan: 5, seq: 1, due: START, principalPart: 5000, interestPart: 50 }),
  toLoanStatement({ n: 6, employeeId: RIDER_ID, status: "released" }),
  toInstallmentStatement({ loan: 6, seq: 1, due: "2026-04-01", principalPart: 6000, interestPart: 60 }),
];

const NOTHING_LEFT = [
  ...DRAFT,
  toPayAdjustmentStatement({ n: 4, run: 2, employeeId: RIDER_ID, amount: -250_000 }),
  toPayAdjustmentStatement({ n: 5, run: 2, employeeId: CASHIER_ID, amount: -1_100_000 }),
];

const LAST_PART = [...DRAFT, `delete from public.installments where loan_id = '${toLoanId(2)}' and seq = 3`];

const OTHER_SHORTAGES = [
  ...DRAFT,
  toPastRun(5, "2026-01-01", "2026-01-31", "monthly"),
  toShortageStatement({ n: 3, employeeId: RIDER_ID, cash: 111, excludedRun: 2 }),
  toShortageStatement({ n: 4, employeeId: RIDER_ID, cash: 222, isDismissed: true }),
  toShortageStatement({ n: 5, employeeId: RIDER_ID, cash: 333, deductedRun: 5 }),
  toShortageStatement({ n: 6, employeeId: HELPER_ID, cash: 444 }),
];

const FINALIZE_CASES = [
  toRunCase("marks the shortages, installments and loans", [...DRAFT, ...LOANS_AROUND]),
  toRunCase("marks debts that took nothing", NOTHING_LEFT),
  toRunCase("pays off a loan with its last part", LAST_PART),
  toRunCase("leaves other shortages as they are", OTHER_SHORTAGES),
  toRunCase("a run without lines or employees", EMPTY_RUN),
  toRunCase("a finalized run", FINALIZED_RUN),
  toRunCase("a line without a pay plan", LOST_PLAN),
  toRunCase("without the cap setting", WITHOUT_THE_CAP),
  ...toIdCases(DRAFT),
  ...toRunAccessCases("payroll.manage", DRAFT),
];

const LARGE_DEDUCTIONS: TPayLineSetup["deductions"] = [
  { kind: "shortage", amount: 2_000_000_000, refId: toShortageId(1), note: "Trip · 1 Mar" },
  { kind: "loan", amount: 2_000_000_000, refId: toLoanId(1), note: "Installment 1 of 1" },
];

const toLargeLine = (run: number, employeeId: string) =>
  toPayLineStatement({
    run,
    employeeId,
    base: 2_000_000_000,
    incentive: 100_000_000,
    adjustments: 147_483_647,
    deductions: LARGE_DEDUCTIONS,
    net: 2_000_000_000,
  });

export const STORED_LINES = [
  toPayLineStatement({
    run: 2,
    employeeId: RIDER_ID,
    daysWorked: 9,
    daysWorkedOverride: 8,
    delivered: 7,
    base: 6000,
    incentive: 500,
    adjustments: 400,
    deductions: [
      { kind: "carry_over", amount: 300, refId: null, note: "From previous run" },
      { kind: "credit", amount: 200, refId: null },
    ],
    creditHeld: 110,
    creditRecovered: 120,
    paidLeaveDays: 2,
    unpaidLeaveDays: 3,
    carriedOver: 130,
    net: 6400,
  }),
  toPayLineStatement({ run: 2, employeeId: CASHIER_ID, base: 5000, net: 6000 }),
];

export const STORED_ADJUSTMENTS = [
  toPayAdjustmentStatement({ n: 2, run: 2, employeeId: RIDER_ID, amount: 100, createdAt: "2026-03-05T00:00:00.000Z" }),
  toPayAdjustmentStatement({ n: 1, run: 2, employeeId: RIDER_ID, amount: 300, createdAt: "2026-03-05T00:00:00.000Z" }),
  toPayAdjustmentStatement({ n: 3, run: 2, employeeId: RIDER_ID, amount: 0, createdAt: "2026-03-04T00:00:00.000Z" }),
];

const STORED = [DRAFT_RUN, ...STORED_LINES, ...STORED_ADJUSTMENTS];

const LARGE = [toPastRun(2, START, END), toLargeLine(2, RIDER_ID), toLargeLine(2, CASHIER_ID)];

const NAMES = [
  toName(OWNER_ID, "ana", "de Leon"),
  toName(CASHIER_ID, "Ana", "De Leon"),
  toName(RIDER_ID, "Zed", "Abad"),
  toName(SECOND_RIDER_ID, "Amy", "Ábad"),
  toName(WASHER_ID, "Bo", "abad"),
  toName(MULTI_ID, "Same", "Name"),
  toName(HELPER_ID, "Same", "Name"),
];

const NAMED_LINES = [
  DRAFT_RUN,
  ...[MULTI_ID, HELPER_ID, WASHER_ID, SECOND_RIDER_ID, RIDER_ID, CASHIER_ID, OWNER_ID].map((employeeId, index) =>
    toPayLineStatement({ run: 2, employeeId, base: 100 + index, net: 100 + index })
  ),
  ...NAMES,
];

const MANY_RUNS = [
  toPayRunStatement({ n: 4, start: "2026-02-01", end: "2026-02-28", frequency: "daily" }),
  toPayRunStatement({ n: 3, start: "2026-02-01", end: "2026-02-07", frequency: "weekly", status: "finalized", finalizedById: CASHIER_ID }),
  toPastRun(2, START, END),
  toPayRunStatement({ n: 1, start: "2026-01-01", end: "2026-01-31", frequency: "monthly" }),
  ...STORED_LINES,
  toLargeLine(3, WASHER_ID),
  toLargeLine(3, HELPER_ID),
];

const CHANGED_SOURCES = [...FULL, toPastRun(2, START, END), ...OLD_LINES];

const GET_CASES = [
  toRunCase("a stored run with every column", STORED),
  toRunCase("sums above the int limit", LARGE),
  toRunCase("lines by name with equal names", NAMED_LINES),
  toRunCase("a finalized run keeps its lines when the sources change", CHANGED_SOURCES),
  toRunCase("a run without lines", EMPTY_RUN),
  ...toIdCases(STORED),
  ...toRunAccessCases("payroll.view", STORED),
];

const toListCase = (name: string, setup: readonly string[], options: TCaseOptions = {}) => toCase(name, {}, { ...options, setup });

const LIST_CASES = [
  toListCase("runs with one start, a draft and large sums", MANY_RUNS),
  toListCase("runs without lines", [toPayRunStatement({ n: 1, start: START, end: END })]),
  toListCase("no runs", []),
  toListCase("a run with negative net", [DRAFT_RUN, toPayLineStatement({ run: 2, employeeId: WASHER_ID, base: 100, adjustments: -900, net: -800 })]),
  ...toMemberAccessCases({
    permission: "payroll.view",
    call: (name, { actor, setup = [] }) => toListCase(name, [...MANY_RUNS, ...setup], { actor }),
  }),
];

const SEED_FREQUENCIES = ["daily", "semi_monthly"] as const;

const SEED_DRAFT_IDS = { daily: toPayRunId(801), semi_monthly: toPayRunId(802) };

const toSeedDraft = (frequency: "daily" | "semi_monthly") => {
  const isDraft = `status = 'draft' and frequency = '${frequency}'`;

  return [
    `update public.pay_lines set run_id = '${SEED_DRAFT_IDS[frequency]}' where run_id in (select id from public.pay_runs where ${isDraft})`,
    `update public.pay_runs set id = '${SEED_DRAFT_IDS[frequency]}' where ${isDraft}`,
  ];
};

const SEED_CASES: readonly TWrittenCase[] = SEED_FREQUENCIES.map((frequency) => ({
  name: `the ${frequency} draft of the seed`,
  args: { id: SEED_DRAFT_IDS[frequency] },
  setup: toSeedDraft(frequency),
  now: NOW,
  ...AS_OWNER,
}));

const SEED_LIST_CASE: TWrittenCase = { name: "the runs of the seed", args: {}, setup: [], now: NOW, ...AS_OWNER };

export const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toCreate = (period: TPeriod = {}) => toCall("create_pay_run", { body: toBody(period) });

export const toFinalize = (n = 2) => toCall("finalize_pay_run", { id: toPayRunId(n) });

export const toRecompute = (n = 2) => toCall("recompute_pay_run", { id: toPayRunId(n) });

export const RACE_DRAFT = [...CLEAR, ...DRAFT];

const NEXT_PERIOD = { start: "2026-03-17", end: "2026-03-31" };

const SHARED_DEBTS = [
  ...RACE_DRAFT,
  toPayRunStatement({ n: 6, start: "2026-03-09", end: END, frequency: "weekly" }),
  toPayLineStatement({ run: 6, employeeId: RIDER_ID }),
];

const TWO_DRAFTS = [...CLEAR, ...TWO_PLANS, DRAFT_RUN, toPayRunStatement({ n: 6, start: START, end: END, frequency: "weekly" })];

export const payRunCases: TCasesByFunction = {
  create_pay_run: {
    ...rpcContract.create_pay_run,
    cases: CREATE_CASES,
    races: [
      { name: "two creates for one period", setup: [...CLEAR, ...FULL], first: toCreate(), second: toCreate() },
      { name: "a create for the next period waits and finds the draft", setup: [...CLEAR, ...TWO_PLANS], first: toCreate(), second: toCreate(NEXT_PERIOD) },
      {
        name: "a create for another frequency waits",
        setup: [...CLEAR, ...TWO_PLANS],
        first: toCreate(),
        second: toCreate({ frequency: "weekly" }),
      },
      { name: "a create for the next period waits for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toCreate(NEXT_PERIOD) },
    ],
  },
  recompute_pay_run: {
    ...rpcContract.recompute_pay_run,
    cases: [...RECOMPUTE_CASES, ...SEED_CASES],
    races: [
      { name: "a recompute waits for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toRecompute() },
      { name: "a recompute of another run does not wait", setup: TWO_DRAFTS, first: toRecompute(), second: toRecompute(6) },
    ],
  },
  finalize_pay_run: {
    ...rpcContract.finalize_pay_run,
    cases: [...FINALIZE_CASES, ...SEED_CASES],
    races: [
      { name: "two finalizes of one run", setup: RACE_DRAFT, first: toFinalize(), second: toFinalize() },
      { name: "a finalize waits for a recompute", setup: RACE_DRAFT, first: toRecompute(), second: toFinalize() },
      { name: "two finalizes of runs that hold the same debts", setup: SHARED_DEBTS, first: toFinalize(), second: toFinalize(6) },
    ],
  },
  get_pay_run: {
    ...rpcContract.get_pay_run,
    cases: GET_CASES,
    races: [{ name: "a read does not wait for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toCall("get_pay_run", { id: toPayRunId(2) }) }],
  },
  list_pay_runs: {
    ...rpcContract.list_pay_runs,
    cases: [SEED_LIST_CASE, ...LIST_CASES],
    races: [{ name: "a list does not wait for a finalize", setup: RACE_DRAFT, first: toFinalize(), second: toCall("list_pay_runs", {}) }],
  },
};
