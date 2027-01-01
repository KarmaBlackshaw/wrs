import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_ABSENCES } from "./support/clearAbsences.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { RIDER_ROLE_ID } from "./support/roleIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAbsenceStatement } from "./support/toAbsenceStatement.ts";
import { toCoverageStatement } from "./support/toCoverageStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toNoPayPlanStatement } from "./support/toNoPayPlanStatement.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPayPlanStatement } from "./support/toPayPlanStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string } };

const NOW = "2026-06-15T04:00:00.000Z";

const LETTERED_RIDER_ID = "00000000-0000-4000-b540-0000000000ab";

const toCase = (name: string, body: TJson, { setup = [], actor = AS_OWNER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: { body },
  setup: [...CLEAR_ABSENCES, ...setup],
  now: NOW,
  ...actor,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toGrant = (employeeId: string) => toOverrideStatements({ employeeId, effect: "grant", codes: ["trips.drive"] });
const toRemoval = (employeeId: string) => toOverrideStatements({ employeeId, effect: "remove", codes: ["trips.drive"] });
const toInactive = (actorId: string) => toActiveStatement({ actorId, isActive: false });

const toName = ({ employeeId, firstName, lastName }: { employeeId: string; firstName: string; lastName: string }) =>
  `update public.employees set first_name = '${firstName}', last_name = '${lastName}' where id = '${employeeId}'`;

const toHeld = (n: number, riderId = RIDER_ID) => toCustomerStatement({ n, riderId });

const FIRST = toHeld(1);
const SECOND = toHeld(2);
const ELSEWHERE = toHeld(3, SECOND_RIDER_ID);
const CUSTOMERS = [FIRST, SECOND, ELSEWHERE];

const PERIOD = { employeeId: RIDER_ID, from: "2026-06-15", to: "2026-06-17" };

const LETTERED_RIDER = `insert into public.employees (id, created_at, updated_at, username, active, hire_date, first_name, last_name, role_id)
  values ('${LETTERED_RIDER_ID}', '${SETUP_TIME}', '${SETUP_TIME}', 'lito', true, '2026-01-01', 'Lito', 'Letters', '${RIDER_ROLE_ID}')`;

const toPreviewCase = (name: string, body: TJsonObject = {}, options: TCaseOptions = {}) => toCase(name, { ...PERIOD, ...body }, options);

const SATURDAY_TO_SUNDAY = { from: "2026-06-20", to: "2026-06-21" };
const FROM_SUNDAY = { from: "2026-06-21", to: "2026-06-23" };

const toDue = ({ n, interval, at, isVoided }: { n: number; interval?: number; at?: string; isVoided?: boolean }) => [
  toCustomerStatement({ n, riderId: RIDER_ID, interval }),
  ...(at == null ? [] : [toDeliveryStatement({ n, customer: n, at, isVoided })]),
];

const DELIVERED_AT = "2026-06-12T04:00:00.000Z";

const DUE_AROUND_THE_LAST_DAY = [
  ...toDue({ n: 1, interval: 7, at: DELIVERED_AT }),
  ...toDue({ n: 2, interval: 8, at: DELIVERED_AT }),
  ...toDue({ n: 3, interval: 9, at: DELIVERED_AT }),
  ...toDue({ n: 4, interval: 8, at: "2026-06-12T15:59:59.999Z" }),
  ...toDue({ n: 5, interval: 8, at: "2026-06-12T16:00:00.000Z" }),
];

const WITHOUT_A_DUE_DAY = [
  ...toDue({ n: 1, interval: 7 }),
  ...toDue({ n: 2, at: DELIVERED_AT }),
  ...toDue({ n: 3, interval: 30, at: "2026-06-14T04:00:00.000Z", isVoided: true }),
];

const NAMED_RIDERS = [
  ...toGrant(WASHER_ID),
  ...toGrant(HELPER_ID),
  ...toGrant(CASHIER_ID),
  toName({ employeeId: SECOND_RIDER_ID, firstName: "Ramil", lastName: "bautista" }),
  toName({ employeeId: OWNER_ID, firstName: "Demo", lastName: "Ñaña" }),
  toName({ employeeId: MULTI_ID, firstName: "Corazon", lastName: "Zamora" }),
  toName({ employeeId: WASHER_ID, firstName: "Zed", lastName: "Diaz" }),
  toName({ employeeId: CASHIER_ID, firstName: "Zed", lastName: "Diaz" }),
  toName({ employeeId: HELPER_ID, firstName: "Abe", lastName: "Diaz" }),
];

const ABSENT_RIDERS = [
  ...toGrant(WASHER_ID),
  toAbsenceStatement({ n: 1, employeeId: SECOND_RIDER_ID, from: "2026-06-10", to: "2026-06-14" }),
  toAbsenceStatement({ n: 2, employeeId: OWNER_ID, from: "2026-06-10", to: "2026-06-15" }),
  toAbsenceStatement({ n: 3, employeeId: MULTI_ID, from: "2026-06-17", to: "2026-06-20" }),
  toAbsenceStatement({ n: 4, employeeId: WASHER_ID, from: "2026-06-18", to: "2026-06-20" }),
];

const NO_RIDER_ON_SUNDAY = toRemoval(OWNER_ID);

const FIVE_CUSTOMERS = [5, 4, 3, 2, 1].map((n) => toHeld(n));

const BAD_DAYS: readonly string[] = ["2026-02-30", "0000-01-01"];

const PREVIEW_CASES = [
  toPreviewCase("five customers over two riders", {}, { setup: [...FIVE_CUSTOMERS, ...toRemoval(OWNER_ID)] }),
  toPreviewCase("customers due around the last day", { to: "2026-06-20" }, { setup: DUE_AROUND_THE_LAST_DAY }),
  toPreviewCase("customers without a due day", { to: "2026-06-20" }, { setup: WITHOUT_A_DUE_DAY }),
  toPreviewCase("a pending customer", {}, { setup: [toCustomerStatement({ n: 1, riderId: RIDER_ID, status: "pending" })] }),
  toPreviewCase("riders ordered by name", {}, { setup: [FIRST, ...NAMED_RIDERS] }),
  toPreviewCase("riders absent around the days", {}, { setup: [FIRST, ...ABSENT_RIDERS] }),
  toPreviewCase("an inactive rider", {}, { setup: [FIRST, toInactive(SECOND_RIDER_ID)] }),
  toPreviewCase("a rider without the drive permission", {}, { setup: [FIRST, ...toRemoval(MULTI_ID)] }),
  toPreviewCase("a washer with the drive permission", {}, { setup: [FIRST, ...toGrant(WASHER_ID)] }),
  toPreviewCase(
    "a rider who covers already on those days",
    {},
    {
      setup: [
        FIRST,
        toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-06-15", to: "2026-06-17" }),
        toCoverageStatement({ absence: 1, customer: 1, riderId: SECOND_RIDER_ID }),
      ],
    }
  ),
  toPreviewCase("riders who rest on the second day are kept", SATURDAY_TO_SUNDAY, { setup: [FIRST] }),
  toPreviewCase("riders who rest on the first day are left out", FROM_SUNDAY, { setup: [FIRST] }),
  toPreviewCase("a rider whose plan starts after the first day", FROM_SUNDAY, {
    setup: [
      FIRST,
      toNoPayPlanStatement(SECOND_RIDER_ID),
      toPayPlanStatement({ n: 1, employeeId: SECOND_RIDER_ID, effectiveFrom: "2026-06-22", restWeekday: 0 }),
    ],
  }),
  toPreviewCase("two customers and no rider", FROM_SUNDAY, { setup: [FIRST, SECOND, ...NO_RIDER_ON_SUNDAY] }),
  toPreviewCase("no customer and no rider", FROM_SUNDAY, { setup: NO_RIDER_ON_SUNDAY }),
  toPreviewCase("no customer due", {}, { setup: [...toDue({ n: 1, interval: 30, at: DELIVERED_AT }), ELSEWHERE] }),
  toPreviewCase("an absent washer", { employeeId: WASHER_ID }, { setup: [FIRST] }),
  toPreviewCase("an absent inactive employee", {}, { setup: [FIRST, toInactive(RIDER_ID)] }),
  toPreviewCase("the last day before the first day for an unknown employee", { employeeId: UNKNOWN_ID, from: "2026-06-17", to: "2026-06-15" }),
  toPreviewCase(
    "an employee id in capitals",
    { employeeId: LETTERED_RIDER_ID.toUpperCase() },
    {
      setup: [LETTERED_RIDER, toHeld(1, LETTERED_RIDER_ID)],
    }
  ),
  toPreviewCase("an unknown employee", { employeeId: UNKNOWN_ID }),
  toPreviewCase("a null employee id", { employeeId: null }),
  ...BAD_DAYS.flatMap((day) => [toPreviewCase(`from ${day}`, { from: day }), toPreviewCase(`to ${day}`, { to: day })]),
  toPreviewCase("one day in the year 9999", { from: "9999-12-31", to: "9999-12-31" }, { setup: [FIRST] }),
  ...toMemberAccessCases({
    permission: "payroll.manage",
    call: (name, options) => toPreviewCase(name, {}, { ...options, setup: [...(options.setup ?? []), FIRST] }),
  }),
];

const toCover = (customer: number, coveringRiderId: string) => ({ customerId: toCustomerId(customer), coveringRiderId });

const toCreateCase = (name: string, body: TJsonObject = {}, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { ...PERIOD, coverage: [], ...body }, { ...options, setup: [...CUSTOMERS, ...setup] });

const EXISTING = toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-06-10", to: "2026-06-12" });

const TWO_PLANS = [
  toNoPayPlanStatement(RIDER_ID),
  toPayPlanStatement({ n: 1, employeeId: RIDER_ID, effectiveTo: "2026-06-16", restWeekday: 0 }),
  toPayPlanStatement({ n: 2, employeeId: RIDER_ID, effectiveFrom: "2026-06-17", restWeekday: 3 }),
];

const TOUCHING_DAYS: readonly (readonly [string, string, string])[] = [
  ["the first day on the last day of another", "2026-06-12", "2026-06-14"],
  ["the last day on the first day of another", "2026-06-08", "2026-06-10"],
  ["the day after another", "2026-06-13", "2026-06-14"],
  ["the day before another", "2026-06-08", "2026-06-09"],
];

const OVERLAPS = [
  toAbsenceStatement({ n: 3, employeeId: RIDER_ID, from: "2026-06-16", to: "2026-06-16" }),
  toAbsenceStatement({ n: 2, employeeId: RIDER_ID, from: "2026-06-15", to: "2026-06-15" }),
  toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-06-17", to: "2026-06-17" }),
];

const SAME_FIRST_DAY = [
  toAbsenceStatement({ n: 2, employeeId: RIDER_ID, from: "2026-06-16", to: "2026-06-17" }),
  toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-06-16", to: "2026-06-16" }),
];

const BAD_COVERAGE: readonly (readonly [string, TJson])[] = [
  ["as null", null],
  ["as an object", {}],
  ["with a null entry", [null]],
  ["with a customer id that is a number", [{ customerId: 5, coveringRiderId: SECOND_RIDER_ID }]],
  ["with a rider id that is not a uuid", [{ customerId: toCustomerId(1), coveringRiderId: "rider" }]],
];

const CREATE_CASES = [
  toCreateCase("two customers with two riders", { coverage: [toCover(2, MULTI_ID), toCover(1, SECOND_RIDER_ID)] }),
  toCreateCase("no cover"),
  toCreateCase("one day", { to: "2026-06-15", coverage: [toCover(1, SECOND_RIDER_ID)] }),
  toCreateCase("an absent washer without cover", { employeeId: WASHER_ID }),
  toCreateCase(
    "an employee id in capitals with cover",
    {
      employeeId: LETTERED_RIDER_ID.toUpperCase(),
      coverage: [toCover(4, SECOND_RIDER_ID)],
    },
    { setup: [LETTERED_RIDER, toHeld(4, LETTERED_RIDER_ID)] }
  ),
  toCreateCase("days over a rest day", { from: "2026-06-13", to: "2026-06-16" }),
  toCreateCase("days over a change of plan", { from: "2026-06-13", to: "2026-06-24" }, { setup: TWO_PLANS }),
  ...TOUCHING_DAYS.map(([name, from, to]) => toCreateCase(name, { from, to }, { setup: [EXISTING] })),
  toCreateCase(
    "an absence of another employee on the same days",
    {},
    {
      setup: [toAbsenceStatement({ n: 1, employeeId: WASHER_ID, from: "2026-06-15", to: "2026-06-17" })],
    }
  ),
  toCreateCase("three overlaps name the earliest", {}, { setup: OVERLAPS }),
  toCreateCase("two overlaps from one day name the lower id", {}, { setup: SAME_FIRST_DAY }),
  toCreateCase(
    "an overlap and a bad customer",
    { coverage: [toCover(3, MULTI_ID)] },
    {
      setup: [toAbsenceStatement({ n: 1, employeeId: RIDER_ID, from: "2026-06-15", to: "2026-06-15" })],
    }
  ),
  toCreateCase("one customer with two riders", { coverage: [toCover(1, SECOND_RIDER_ID), toCover(1, MULTI_ID)] }),
  toCreateCase("a customer of another rider before a repeated customer", {
    coverage: [toCover(3, MULTI_ID), toCover(1, SECOND_RIDER_ID), toCover(1, MULTI_ID)],
  }),
  toCreateCase("one customer once in capitals", {
    coverage: [toCover(1, SECOND_RIDER_ID), { customerId: toCustomerId(1).toUpperCase(), coveringRiderId: MULTI_ID }],
  }),
  toCreateCase("a covering rider id in capitals", { coverage: [toCover(1, LETTERED_RIDER_ID.toUpperCase())] }, { setup: [LETTERED_RIDER] }),
  toCreateCase("a customer of another rider", { coverage: [toCover(3, MULTI_ID)] }),
  toCreateCase("a second entry with a customer of another rider", { coverage: [toCover(1, SECOND_RIDER_ID), toCover(3, MULTI_ID)] }),
  toCreateCase("two bad customers, the higher id first", { coverage: [toCover(999, MULTI_ID), toCover(3, MULTI_ID)] }),
  toCreateCase("a second entry with a bad rider", { coverage: [toCover(1, SECOND_RIDER_ID), toCover(2, WASHER_ID)] }),
  toCreateCase("two bad riders, the higher id first", { coverage: [toCover(1, HELPER_ID), toCover(2, WASHER_ID)] }),
  toCreateCase("a bad rider before a bad customer", { coverage: [toCover(1, WASHER_ID), toCover(3, MULTI_ID)] }),
  toCreateCase("an inactive covering rider", { coverage: [toCover(1, SECOND_RIDER_ID)] }, { setup: [toInactive(SECOND_RIDER_ID)] }),
  toCreateCase(
    "a covering rider absent from the last day",
    { coverage: [toCover(1, SECOND_RIDER_ID)] },
    {
      setup: [toAbsenceStatement({ n: 1, employeeId: SECOND_RIDER_ID, from: "2026-06-17", to: "2026-06-20" })],
    }
  ),
  toCreateCase("a covering rider who rests on the first day", { ...FROM_SUNDAY, coverage: [toCover(1, SECOND_RIDER_ID)] }),
  toCreateCase("a covering rider who rests on the second day", { ...SATURDAY_TO_SUNDAY, coverage: [toCover(1, SECOND_RIDER_ID)] }),
  toCreateCase("the absent rider covers himself", { coverage: [toCover(1, RIDER_ID)] }),
  toCreateCase("a customer who is not due", { coverage: [toCover(4, SECOND_RIDER_ID)] }, { setup: toDue({ n: 4, interval: 30, at: DELIVERED_AT }) }),
  toCreateCase("a bad entry and a last day before the first day", { from: "2026-06-17", to: "2026-06-15", coverage: [null] }),
  ...BAD_COVERAGE.map(([name, coverage]) => toCreateCase(`coverage ${name}`, { coverage })),
  toCase("no coverage key", PERIOD, { setup: CUSTOMERS }),
  ...toMemberAccessCases({
    permission: "payroll.manage",
    call: (name, options) => toCreateCase(name, { coverage: [toCover(1, SECOND_RIDER_ID)] }, options),
  }),
];

const RACE_SETUP = [...CLEAR_ABSENCES, ...CUSTOMERS];

const toCreateCall = (employeeId: string, coverage: TJson[] = []) => toCall("create_absence", { body: { ...PERIOD, employeeId, coverage } });

const COVERS_FIRST = toCreateCall(RIDER_ID, [toCover(1, SECOND_RIDER_ID)]);

const COMMIT_AWAY = toCall("commit_distribution", { body: { assignments: [{ customerId: toCustomerId(1), riderId: MULTI_ID }] } });

const UPDATE_AWAY = toCall("update_customer", { id: toCustomerId(1), body: { riderId: MULTI_ID } });

export const absenceCases: TCasesByFunction = {
  preview_absence: {
    ...rpcContract.preview_absence,
    cases: PREVIEW_CASES,
    races: [],
  },
  create_absence: {
    ...rpcContract.create_absence,
    cases: CREATE_CASES,
    races: [
      { name: "two absences of one employee", setup: RACE_SETUP, first: toCreateCall(RIDER_ID), second: toCreateCall(RIDER_ID) },
      { name: "another employee does not wait", setup: RACE_SETUP, first: toCreateCall(RIDER_ID), second: toCreateCall(WASHER_ID) },
      { name: "a cover before a commit of the customer", setup: RACE_SETUP, first: COVERS_FIRST, second: COMMIT_AWAY },
      { name: "a commit of the customer before a cover", setup: RACE_SETUP, first: COMMIT_AWAY, second: COVERS_FIRST },
      { name: "an update of the customer before a cover", setup: RACE_SETUP, first: UPDATE_AWAY, second: COVERS_FIRST },
      {
        name: "the covering rider becomes absent first",
        setup: RACE_SETUP,
        first: toCreateCall(SECOND_RIDER_ID),
        second: COVERS_FIRST,
      },
    ],
  },
};
