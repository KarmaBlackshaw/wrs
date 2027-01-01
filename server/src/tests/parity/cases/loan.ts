import type { TLoanMethod, TLoanStatus } from "@wrs/contract/loan";
import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_DRAWER } from "./support/clearDrawer.ts";
import { CASHIER_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toDrawerSessionStatement } from "./support/toDrawerSessionStatement.ts";
import { toFileRowStatement } from "./support/toFileRowStatement.ts";
import { toInstallmentStatement } from "./support/toInstallmentStatement.ts";
import { toLoanId } from "./support/toLoanId.ts";
import { toLoanStatement, type TLoanSetup } from "./support/toLoanStatement.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toNoPayPlanStatement } from "./support/toNoPayPlanStatement.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toPayPlanStatement } from "./support/toPayPlanStatement.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };

type TTerms = { name: string; principal: number; ratePct: number; method: TLoanMethod; termMonths: number };

const NOW = "2026-06-15T04:00:00.000Z";
const AFTER_NOW = "2026-06-15T04:00:00.001Z";
const BEFORE_MANILA_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MANILA_MIDNIGHT = "2026-06-15T16:00:00.000Z";
const SINCE = "2026-01-01T00:00:00.000Z";
const EARLIER = "2026-06-01T02:03:04.567Z";
const LATER = "2026-06-02T02:03:04.567Z";

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };
const AS_RIDER = { actorId: RIDER_ID, workspace: "rider" };
const AS_WASHER = { actorId: WASHER_ID, workspace: "washer" };

const UNKNOWN_LOAN_ID = toLoanId(999);
const PAY_RUN_ID = "00000000-0000-4000-b520-000000000099";

const ADVANCE: Omit<TLoanSetup, "n"> = { type: "advance", ratePct: 0, method: null, termMonths: null };

const CLEAR_LOANS = ["delete from public.installments", "delete from public.loans"];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup,
  now,
  ...actor,
});

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toSetting = (key: string, value: TJson, effectiveFrom = SINCE) => toSettingStatement({ key, value, effectiveFrom });

const toMissingSetting = (key: string) => `delete from public.settings where key = '${key}'`;

const VALUE_TABLE: readonly TTerms[] = [
  { name: "625 at 9.04 flat for 1 month", principal: 625, ratePct: 9.04, method: "flat", termMonths: 1 },
  { name: "1875 at 9.04 diminishing for 3 months", principal: 1875, ratePct: 9.04, method: "diminishing", termMonths: 3 },
  { name: "101 at 2.5 flat for 3 months", principal: 101, ratePct: 2.5, method: "flat", termMonths: 3 },
  { name: "101 at 50 diminishing for 3 months", principal: 101, ratePct: 50, method: "diminishing", termMonths: 3 },
  { name: "100001 at 2.35 diminishing for 6 months", principal: 100_001, ratePct: 2.35, method: "diminishing", termMonths: 6 },
  { name: "5 at 2 flat for 6 months", principal: 5, ratePct: 2, method: "flat", termMonths: 6 },
  { name: "101 without interest for 2 months", principal: 101, ratePct: 0, method: "flat", termMonths: 2 },
  { name: "the highest principal at 1.25 flat for 12 months", principal: 2_147_483_647, ratePct: 1.25, method: "flat", termMonths: 12 },
];

const toRequestCase = (name: string, body: TJson, { actor = AS_CASHIER, ...options }: TCaseOptions = {}) => toCase(name, { body }, { ...options, actor });

const toTermRequestCase = ({ name, principal, ratePct, method, termMonths }: TTerms) =>
  toRequestCase(
    name,
    { type: "loan", principal, termMonths },
    {
      setup: [
        toSetting("loan.maxAmount", 2_147_483_647),
        toSetting("loan.maxTermMonths", 12),
        toSetting("loan.interestRatePct", ratePct),
        toSetting("loan.interestMethod", method),
      ],
    }
  );

const toAdvance = (principal: number): TJsonObject => ({ type: "advance", principal });

const toTermLoan = (principal: number, termMonths: number): TJsonObject => ({ type: "loan", principal, termMonths });

const toOverridePlan = (maxLoanAmountOverride: number, dates: { effectiveFrom?: string; effectiveTo?: string } = {}) => [
  toNoPayPlanStatement(CASHIER_ID),
  toPayPlanStatement({ n: 1, employeeId: CASHIER_ID, maxLoanAmountOverride, ...dates }),
];

const NEW_PLAN = toOverridePlan(50_000, { effectiveFrom: "2026-06-16" });

const LATER_SETTINGS = ["loan.maxTermMonths", "loan.interestRatePct", "loan.interestMethod"];

const REQUEST_CASES = [
  ...VALUE_TABLE.map(toTermRequestCase),
  toTermRequestCase({ name: "a rate of 2.345 is kept as 2.35", principal: 100_000, ratePct: 2.345, method: "flat", termMonths: 1 }),
  toRequestCase("exactly the maximum of the setting", toAdvance(1_000_000)),
  toRequestCase("one centavo above the maximum of the setting", toAdvance(1_000_001)),
  toRequestCase("exactly the maximum of the pay plan", toAdvance(50_000), { setup: toOverridePlan(50_000) }),
  toRequestCase("one centavo above the maximum of the pay plan", toAdvance(50_001), { setup: toOverridePlan(50_000) }),
  toRequestCase("a pay plan maximum above the setting", toAdvance(1_500_000), { setup: toOverridePlan(2_000_000) }),
  toRequestCase("a pay plan maximum of zero", toAdvance(1), { setup: toOverridePlan(0) }),
  toRequestCase("a pay plan maximum without the setting", toAdvance(500), { setup: [...toOverridePlan(500), toMissingSetting("loan.maxAmount")] }),
  toRequestCase("no pay plan maximum and no setting", toAdvance(500), { setup: [toMissingSetting("loan.maxAmount")] }),
  toRequestCase("a plan that starts tomorrow, before midnight in Manila", toAdvance(50_001), { setup: NEW_PLAN, now: BEFORE_MANILA_MIDNIGHT }),
  toRequestCase("a plan that starts today, from midnight in Manila", toAdvance(50_001), { setup: NEW_PLAN, now: MANILA_MIDNIGHT }),
  toRequestCase("a plan that ended yesterday", toAdvance(50_001), { setup: toOverridePlan(50_000, { effectiveTo: "2026-06-14" }) }),
  toRequestCase("a plan that ends today", toAdvance(50_001), { setup: toOverridePlan(50_000, { effectiveTo: "2026-06-15" }) }),
  toRequestCase("a maximum that starts now", toAdvance(50_001), { setup: [toSetting("loan.maxAmount", 50_000, NOW)] }),
  toRequestCase("a maximum that starts a millisecond later", toAdvance(50_001), { setup: [toSetting("loan.maxAmount", 50_000, AFTER_NOW)] }),
  toRequestCase("a rate that starts now", toTermLoan(100_000, 1), { setup: [toSetting("loan.interestRatePct", 5, NOW)] }),
  toRequestCase("a rate that starts a millisecond later", toTermLoan(100_000, 1), { setup: [toSetting("loan.interestRatePct", 5, AFTER_NOW)] }),
  toRequestCase("an advance ignores a term of 99", { type: "advance", principal: 1000, termMonths: 99 }),
  toRequestCase("an advance above the maximum with a term", { type: "advance", principal: 1_000_001, termMonths: 99 }),
  toRequestCase("a loan without a term and without the term setting", { type: "loan", principal: 1000 }, { setup: [toMissingSetting("loan.maxTermMonths")] }),
  toRequestCase("a loan without a term above the maximum", { type: "loan", principal: 1_000_001 }),
  ...LATER_SETTINGS.map((key) => toRequestCase(`a loan without the setting ${key}`, toTermLoan(1000, 3), { setup: [toMissingSetting(key)] })),
  toRequestCase("all later settings missing", toTermLoan(1000, 3), { setup: LATER_SETTINGS.map(toMissingSetting) }),
  toRequestCase("the rate and the method missing", toTermLoan(1000, 3), {
    setup: [toMissingSetting("loan.interestRatePct"), toMissingSetting("loan.interestMethod")],
  }),
  toRequestCase("principal and term both above the maximum", toTermLoan(1_000_001, 7)),
  toRequestCase("a term of exactly the maximum", toTermLoan(1000, 6)),
  toRequestCase("a term one month above the maximum", toTermLoan(1000, 7)),
  toRequestCase("a bad type and a bad principal", { type: "gift", principal: 0 }),
  toRequestCase("a bad principal and a bad term", { type: "loan", principal: 0, termMonths: 0 }),
  toRequestCase("an advance with a null term", { type: "advance", principal: 100, termMonths: null }),
  toRequestCase("an advance with a term of zero", { type: "advance", principal: 100, termMonths: 0 }),
];

const toListCase = (name: string, query: TJson, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { query }, { ...options, setup: [...CLEAR_LOANS, ...setup] });

const STATUSES: readonly TLoanStatus[] = ["requested", "approved", "rejected", "released", "paid"];

const ONE_OF_EACH = [
  toLoanStatement({ n: 1, status: "requested", createdAt: LATER }),
  toLoanStatement({ n: 2, status: "approved", createdAt: EARLIER }),
  toLoanStatement({ n: 3, status: "rejected", approvedById: CASHIER_ID, createdAt: "2026-06-03T00:00:00.000Z" }),
  toLoanStatement({ n: 4, status: "released", method: "diminishing", createdAt: "2026-06-04T00:00:00.000Z" }),
  toLoanStatement({ n: 5, status: "paid", employeeId: SECOND_RIDER_ID, ...ADVANCE, createdAt: "2026-06-05T00:00:00.000Z" }),
];

const AT_ONE_TIME = [1, 2, 3].map((n) => toLoanStatement({ n, createdAt: EARLIER }));

const toPart = ({
  seq,
  principalPart,
  isPaid,
  payRunId,
  loan = 1,
}: {
  seq: number;
  principalPart: number;
  isPaid?: boolean;
  payRunId?: string;
  loan?: number;
}) => toInstallmentStatement({ loan, seq, due: `2026-${String(seq + 6).padStart(2, "0")}-01`, principalPart, interestPart: seq * 11, isPaid, payRunId });

const PARTLY_PAID = [
  toLoanStatement({ n: 1, principal: 10_000, termMonths: 4, status: "released" }),
  toLoanStatement({ n: 2, principal: 5000, status: "released", createdAt: EARLIER }),
  toPart({ seq: 4, principalPart: 4000 }),
  toPart({ seq: 3, principalPart: 3000, isPaid: true, payRunId: PAY_RUN_ID }),
  toPart({ seq: 2, principalPart: 2000, payRunId: PAY_RUN_ID }),
  toPart({ seq: 1, principalPart: 1000, isPaid: true }),
  toPart({ seq: 1, principalPart: 700, isPaid: true, loan: 2 }),
];

const ALL_PAID = [
  toLoanStatement({ n: 1, principal: 3000, termMonths: 2, status: "paid" }),
  toPart({ seq: 1, principalPart: 1000, isPaid: true }),
  toPart({ seq: 2, principalPart: 2000, isPaid: true }),
];

const DUE_OUT_OF_ORDER = [
  toLoanStatement({ n: 1, status: "released" }),
  toInstallmentStatement({ loan: 1, seq: 1, due: "2026-09-01", principalPart: 50_000, interestPart: 2000 }),
  toInstallmentStatement({ loan: 1, seq: 2, due: "2026-08-01", principalPart: 50_001, interestPart: 2000 }),
];

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }),
  ...STATUSES.map((status) => toListCase(`only ${status} loans`, { status }, { setup: ONE_OF_EACH })),
  toListCase("every status, newest first", {}, { setup: ONE_OF_EACH }),
  toListCase("an empty status is no filter", { status: "" }, { setup: ONE_OF_EACH }),
  toListCase("a null status is no filter", { status: null }, { setup: ONE_OF_EACH }),
  toListCase("an unknown status", { status: "open" }, { setup: ONE_OF_EACH }),
  toListCase("a search that matches no name keeps every loan", { q: "nobody" }, { setup: ONE_OF_EACH }),
  toListCase("page 1 of loans with one time", { page: 1, pageSize: 2 }, { setup: AT_ONE_TIME }),
  toListCase("page 2 of loans with one time", { page: 2, pageSize: 2 }, { setup: AT_ONE_TIME }),
  toListCase("the lowest unpaid part and the balance", {}, { setup: PARTLY_PAID }),
  toListCase("every part paid", {}, { setup: ALL_PAID }),
  toListCase("the next payment follows seq, not the due day", {}, { setup: DUE_OUT_OF_ORDER }),
  toListCase("a bad page and a bad status", { page: 0, status: "open" }),
  toListCase("a bad status and a bad search", { q: "a".repeat(101), status: "open" }),
  ...toMemberAccessCases({
    permission: "payroll.view",
    call: (name, options) => toListCase(name, {}, { ...options, setup: [...(options.setup ?? []), ...ONE_OF_EACH] }),
  }),
];

const toScheduleCase = (name: string, { id = toLoanId(1), setup = [], ...options }: TCaseOptions & { id?: string | null } = {}) =>
  toCase(name, { id }, { ...options, setup: [...CLEAR_LOANS, ...setup] });

const toPreviewOf = (name: string, loan: Omit<TLoanSetup, "n">, options: TCaseOptions = {}) =>
  toScheduleCase(name, { ...options, setup: [toLoanStatement({ n: 1, ...loan })] });

const OWN_LOAN = toLoanStatement({ n: 1 });
const WASHER_LOAN = toLoanStatement({ n: 1, employeeId: WASHER_ID });

const STORED_PARTS = [
  toLoanStatement({ n: 1, status: "released" }),
  toLoanStatement({ n: 2, status: "released" }),
  toInstallmentStatement({ loan: 1, seq: 3, due: "2026-09-09", principalPart: 7, interestPart: 1 }),
  toInstallmentStatement({ loan: 1, seq: 2, due: "2026-08-08", principalPart: 5, interestPart: 2, payRunId: PAY_RUN_ID }),
  toInstallmentStatement({ loan: 1, seq: 1, due: "2026-07-07", principalPart: 3, interestPart: 4, isPaid: true }),
  toInstallmentStatement({ loan: 2, seq: 1, due: "2026-07-07", principalPart: 999, interestPart: 9 }),
];

const SCHEDULE_CASES = [
  toScheduleCase("the own loan", { setup: [OWN_LOAN], actor: AS_RIDER }),
  toScheduleCase("the owner reads a loan of another employee", { setup: [WASHER_LOAN] }),
  toScheduleCase("stored parts of a loan of another employee", { setup: STORED_PARTS, actor: AS_WASHER }),
  toScheduleCase("stored parts win over the calculation", { setup: STORED_PARTS }),
  toScheduleCase("an unknown loan read by a rider", { id: UNKNOWN_LOAN_ID, actor: AS_RIDER }),
  toScheduleCase("a null loan id", { id: null, setup: [OWN_LOAN] }),
  toScheduleCase("a loan id in capitals", { id: toLoanId(1).toUpperCase(), setup: [OWN_LOAN] }),
  toScheduleCase("a loan id that is not a uuid", { id: "loan", setup: [OWN_LOAN] }),
  ...VALUE_TABLE.map(({ name, ...terms }) => toPreviewOf(`the parts of ${name}`, terms)),
  toPreviewOf("a rejected loan", { status: "rejected" }),
  toPreviewOf("a preview before midnight in Manila", {}, { now: "2026-06-29T15:59:59.999Z" }),
  toPreviewOf("a preview from midnight in Manila", {}, { now: "2026-06-29T16:00:00.000Z" }),
  toPreviewOf("one month before midnight in Manila", { termMonths: 1 }, { now: "2026-06-29T15:59:59.999Z" }),
  toPreviewOf("one month from midnight in Manila", { termMonths: 1 }, { now: "2026-06-29T16:00:00.000Z" }),
  toPreviewOf("months over the end of a year", {}, { now: "2026-11-30T15:59:59.999Z" }),
  toPreviewOf("month ends from 31 January 2026", {}, { now: "2026-01-31T04:00:00.000Z" }),
  toPreviewOf("month ends from 31 January of a leap year", {}, { now: "2028-01-31T04:00:00.000Z" }),
  toPreviewOf("a month end in Manila that is the day before in UTC", { termMonths: 1 }, { now: "2026-03-30T16:00:00.000Z" }),
  toPreviewOf("an advance is due today", ADVANCE, { now: "2026-06-29T16:00:00.000Z" }),
  toPreviewOf("a loan without a method but with a term", { method: null }),
  toPreviewOf("a loan with a method but without a term", { termMonths: null }),
];

const toRejectCase = (
  name: string,
  { id = toLoanId(1), body = { reason: "Too soon" }, setup = [OWN_LOAN], ...options }: TCaseOptions & { id?: string | null; body?: TJson } = {}
) => toCase(name, { id, body }, { ...options, setup });

const GOOD_REASONS: readonly (readonly [string, string])[] = [
  ["with spaces around it", " \u00A0Too soon\u3000 "],
  ["of 255 characters", "a".repeat(255)],
  ["of 255 emoji", "😀".repeat(255)],
];

const BAD_REASONS: readonly (readonly [string, TJson])[] = [
  ["of 256 characters", "a".repeat(256)],
  ["of only spaces", "   "],
  ["as null", null],
  ["as a number", 5],
];

const DECIDED: readonly TLoanStatus[] = ["approved", "rejected", "released", "paid"];

const REJECT_CASES = [
  ...[...GOOD_REASONS, ...BAD_REASONS].map(([name, reason]) => toRejectCase(`a reason ${name}`, { body: { reason } })),
  toRejectCase("an unknown loan and a bad reason", { id: UNKNOWN_LOAN_ID, body: { reason: "" } }),
  ...DECIDED.map((status) => toRejectCase(`a loan that is ${status}`, { setup: [toLoanStatement({ n: 1, status })] })),
  toRejectCase("an unknown loan", { id: UNKNOWN_LOAN_ID }),
  toRejectCase("a null loan id", { id: null }),
  toRejectCase("a loan id in capitals", { id: toLoanId(1).toUpperCase() }),
  toRejectCase("a loan id that is not a uuid", { id: "loan" }),
  ...toMemberAccessCases({
    permission: "payroll.manage",
    call: (name, options) => toRejectCase(name, { ...options, setup: [...(options.setup ?? []), OWN_LOAN] }),
  }),
];

const IOU_FILE_ID = "00000000-0000-4000-b520-000000000002";
const LETTERED_FILE_ID = "00000000-0000-4000-b520-0000000000ab";

const IOU_FILE = toFileRowStatement({ id: IOU_FILE_ID });

const toCategoryChange = (change: string) => `update public.expense_categories set ${change} where lower(name) = 'loans and advances'`;

const NO_CATEGORY = toCategoryChange("name = 'Loans'");

const toName = (lastName: string) => `update public.employees set first_name = 'A', last_name = '${lastName}' where id = '${RIDER_ID}'`;

const toReleaseCase = (
  name: string,
  { id = toLoanId(1), body = { authorizationFileId: IOU_FILE_ID }, setup = [OWN_LOAN], ...options }: TCaseOptions & { id?: string | null; body?: TJson } = {}
) => toCase(name, { id, body }, { ...options, setup: [...CLEAR_LOANS, IOU_FILE, ...setup] });

const toReleaseOf = (name: string, loan: Omit<TLoanSetup, "n">, options: TCaseOptions = {}) =>
  toReleaseCase(name, { ...options, setup: [toLoanStatement({ n: 1, ...loan }), ...(options.setup ?? [])] });

const NOTE_LIMITS: readonly (readonly [string, Omit<TLoanSetup, "n">, number])[] = [
  ["a loan", {}, 246],
  ["an advance", ADVANCE, 243],
];

const NOTE_CASES = NOTE_LIMITS.flatMap(([name, loan, length]) => [
  toReleaseOf(`${name} with a note of 255 characters`, loan, { setup: [toName("b".repeat(length))] }),
  toReleaseOf(`${name} with a note of 256 characters`, loan, { setup: [toName("b".repeat(length + 1))] }),
]);

const RELEASE_DAYS: readonly (readonly [string, string, number])[] = [
  ["before midnight in Manila", "2026-06-29T15:59:59.999Z", 1],
  ["from midnight in Manila", "2026-06-29T16:00:00.000Z", 1],
  ["over the end of a year", "2026-11-30T15:59:59.999Z", 3],
  ["on 31 January", "2026-01-31T04:00:00.000Z", 3],
  ["on 31 January of a leap year", "2028-01-31T04:00:00.000Z", 3],
  ["on a month end in Manila that is the day before in UTC", "2026-03-30T16:00:00.000Z", 1],
];

const BAD_FILES: readonly (readonly [string, TJson])[] = [
  ["a null body", null],
  ["a body that is a list", []],
  ["no file id", {}],
  ["a null file id", { authorizationFileId: null }],
  ["a file id that is a number", { authorizationFileId: 5 }],
  ["a file id that is not a uuid", { authorizationFileId: "iou" }],
];

const RELEASE_CASES = [
  toReleaseCase("a flat loan"),
  toReleaseOf("a diminishing loan", { method: "diminishing", principal: 1875, ratePct: 9.04 }),
  toReleaseOf("an advance", ADVANCE),
  ...RELEASE_DAYS.map(([name, now, termMonths]) => toReleaseOf(`a loan released ${name}`, { termMonths }, { now })),
  toReleaseOf("an advance released from midnight in Manila", ADVANCE, { now: "2026-06-29T16:00:00.000Z" }),
  ...NOTE_CASES,
  toReleaseCase("from the cashier workspace with an open drawer", {
    actor: { actorId: OWNER_ID, workspace: "cashier" },
    setup: [OWN_LOAN, ...CLEAR_DRAWER, toDrawerSessionStatement({ n: 1, cashierId: OWNER_ID, openingCash: 5000 })],
  }),
  toReleaseCase("a category in capitals", { setup: [OWN_LOAN, toCategoryChange("name = 'LOANS AND ADVANCES'")] }),
  toReleaseCase("a category that is not active", { setup: [OWN_LOAN, toCategoryChange("active = false")] }),
  toReleaseCase("without the category", { setup: [OWN_LOAN, NO_CATEGORY] }),
  toReleaseCase("an unknown loan, file and category", {
    id: UNKNOWN_LOAN_ID,
    body: { authorizationFileId: UNKNOWN_LOAN_ID },
    setup: [NO_CATEGORY],
  }),
  ...DECIDED.map((status) =>
    toReleaseCase(`a loan that is ${status}, without file and category`, {
      body: { authorizationFileId: UNKNOWN_LOAN_ID },
      setup: [toLoanStatement({ n: 1, status }), NO_CATEGORY],
    })
  ),
  toReleaseCase("an unknown file and no category", { body: { authorizationFileId: UNKNOWN_LOAN_ID }, setup: [OWN_LOAN, NO_CATEGORY] }),
  toReleaseCase("an unknown file", { body: { authorizationFileId: UNKNOWN_LOAN_ID } }),
  toReleaseCase("a file id in capitals", {
    body: { authorizationFileId: LETTERED_FILE_ID.toUpperCase() },
    setup: [OWN_LOAN, toFileRowStatement({ id: LETTERED_FILE_ID })],
  }),
  ...BAD_FILES.map(([name, body]) => toReleaseCase(name, { body })),
  toReleaseCase("an unknown loan and a null file id", { id: UNKNOWN_LOAN_ID, body: { authorizationFileId: null } }),
  toReleaseCase("an unknown loan", { id: UNKNOWN_LOAN_ID }),
  toReleaseCase("a null loan id", { id: null }),
  toReleaseCase("a loan id in capitals", { id: toLoanId(1).toUpperCase() }),
  toReleaseCase("a loan id that is not a uuid", { id: "loan" }),
  ...toMemberAccessCases({
    permission: "payroll.manage",
    call: (name, options) => toReleaseCase(name, { ...options, setup: [...(options.setup ?? []), OWN_LOAN] }),
  }),
];

const RELEASE_SETUP = [...CLEAR_LOANS, IOU_FILE, OWN_LOAN];

const RELEASE_CALL = toCall("release_loan", { id: toLoanId(1), body: { authorizationFileId: IOU_FILE_ID } });

const toRejectCall = (n: number, reason = "Too soon") => toCall("reject_loan", { id: toLoanId(n), body: { reason } });

const TWO_LOANS = [toLoanStatement({ n: 1 }), toLoanStatement({ n: 2 })];

export const loanCases: TCasesByFunction = {
  request_loan: {
    ...rpcContract.request_loan,
    cases: REQUEST_CASES,
    races: [],
  },
  list_loans: {
    ...rpcContract.list_loans,
    cases: LIST_CASES,
    races: [],
  },
  get_loan_schedule: {
    ...rpcContract.get_loan_schedule,
    cases: SCHEDULE_CASES,
    races: [],
  },
  release_loan: {
    ...rpcContract.release_loan,
    cases: RELEASE_CASES,
    races: [
      { name: "two releases of one loan", setup: RELEASE_SETUP, first: RELEASE_CALL, second: RELEASE_CALL },
      { name: "a release before a reject", setup: RELEASE_SETUP, first: RELEASE_CALL, second: toRejectCall(1) },
      { name: "a reject before a release", setup: RELEASE_SETUP, first: toRejectCall(1), second: RELEASE_CALL },
      {
        name: "the schedule does not wait for a release",
        setup: RELEASE_SETUP,
        first: RELEASE_CALL,
        second: toCall("get_loan_schedule", { id: toLoanId(1) }),
      },
    ],
  },
  reject_loan: {
    ...rpcContract.reject_loan,
    cases: REJECT_CASES,
    races: [
      { name: "two rejections of one loan", setup: TWO_LOANS, first: toRejectCall(1), second: toRejectCall(1, "Again") },
      { name: "another loan does not wait", setup: TWO_LOANS, first: toRejectCall(1), second: toRejectCall(2) },
    ],
  },
};
