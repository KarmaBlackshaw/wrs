import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";

const PLAN_LOW_ID = "00000000-0000-4000-a300-000000000001";
const PLAN_HIGH_ID = "00000000-0000-4000-a300-000000000002";

const CLEAR_WASHER_PLANS = `delete from public.pay_plans where employee_id = '${WASHER_ID}'`;

const toPlanStatement = ({ id, effectiveFrom, effectiveTo }: { id: string; effectiveFrom: string; effectiveTo?: string | null }) =>
  `insert into public.pay_plans (id, created_at, updated_at, employee_id, frequency, rate_basis, base_rate, effective_from, effective_to)
    values ('${id}', '${SETUP_TIME}', '${SETUP_TIME}', '${WASHER_ID}', 'weekly', 'per_day', 40000, '${effectiveFrom}', ${effectiveTo ? `'${effectiveTo}'` : "null"})`;

const BASE_BODY: TJsonObject = { frequency: "weekly", rateBasis: "per_day", baseRate: 50_000, effectiveFrom: "2026-06-01" };

const toCase = (name: string, body: TJson, options?: { employeeId?: string | null; setup?: readonly string[] }) => ({
  name,
  args: { employee_id: options?.employeeId === undefined ? WASHER_ID : options.employeeId, body },
  setup: options?.setup,
  ...AS_OWNER,
});

const toPlanCall = (effectiveFrom: string): TRaceCall => ({
  fn: "create_pay_plan",
  args: { employee_id: WASHER_ID, body: { ...BASE_BODY, effectiveFrom } },
  actorId: OWNER_ID,
  workspace: "owner",
});

export const payPlanCases: TCasesByFunction = {
  create_pay_plan: {
    ...rpcContract.create_pay_plan,
    cases: [
      toCase("first plan for an employee", BASE_BODY, { setup: [CLEAR_WASHER_PLANS] }),
      toCase("open latest plan is closed on the day before", BASE_BODY, {
        setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01" })],
      }),
      toCase("latest plan that already ended keeps its end date", BASE_BODY, {
        setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01", effectiveTo: "2026-05-15" })],
      }),
      toCase(
        "latest plan ending after new start keeps its end date",
        { ...BASE_BODY, effectiveFrom: "2026-05-01" },
        {
          setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01", effectiveTo: "2026-05-15" })],
        }
      ),
      toCase(
        "start equal to latest is refused",
        { ...BASE_BODY, effectiveFrom: "2026-03-01" },
        {
          setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01" })],
        }
      ),
      toCase(
        "start one day after latest closes latest on its own day",
        { ...BASE_BODY, effectiveFrom: "2026-03-02" },
        {
          setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01" })],
        }
      ),
      toCase(
        "start one day before latest is refused",
        { ...BASE_BODY, effectiveFrom: "2026-02-28" },
        {
          setup: [CLEAR_WASHER_PLANS, toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01" })],
        }
      ),
      toCase("two plans with same start tie by id when higher id is open", BASE_BODY, {
        setup: [
          CLEAR_WASHER_PLANS,
          toPlanStatement({ id: PLAN_HIGH_ID, effectiveFrom: "2026-03-01" }),
          toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01", effectiveTo: "2026-04-01" }),
        ],
      }),
      toCase("two plans with same start tie by id when higher id is closed", BASE_BODY, {
        setup: [
          CLEAR_WASHER_PLANS,
          toPlanStatement({ id: PLAN_HIGH_ID, effectiveFrom: "2026-03-01", effectiveTo: "2026-04-01" }),
          toPlanStatement({ id: PLAN_LOW_ID, effectiveFrom: "2026-03-01" }),
        ],
      }),
      toCase("deduction cap 33.335 rounds up", { ...BASE_BODY, deductionCapPct: 33.335 }, { setup: [CLEAR_WASHER_PLANS] }),
      toCase("deduction cap 33.334 rounds down", { ...BASE_BODY, deductionCapPct: 33.334 }, { setup: [CLEAR_WASHER_PLANS] }),
      toCase(
        "every numeric field at its maximum",
        {
          ...BASE_BODY,
          baseRate: 2_147_483_647,
          quota: 2_147_483_647,
          incentivePerContainer: 2_147_483_647,
          deductionCapPct: 100,
          restWeekday: 6,
          ptoDaysOverride: 32_767,
          maxLoanAmountOverride: 2_147_483_647,
        },
        { setup: [CLEAR_WASHER_PLANS] }
      ),
      toCase(
        "every numeric field at zero",
        {
          ...BASE_BODY,
          baseRate: 0,
          quota: 0,
          incentivePerContainer: 0,
          deductionCapPct: 0,
          restWeekday: 0,
          ptoDaysOverride: 0,
          maxLoanAmountOverride: 0,
        },
        { setup: [CLEAR_WASHER_PLANS] }
      ),
      toCase("baseRate above max", { ...BASE_BODY, baseRate: 2_147_483_648 }),
      toCase("quota above max", { ...BASE_BODY, quota: 2_147_483_648 }),
      toCase("incentivePerContainer above max", { ...BASE_BODY, incentivePerContainer: 2_147_483_648 }),
      toCase("deductionCapPct above max", { ...BASE_BODY, deductionCapPct: 100.01 }),
      toCase("ptoDaysOverride above max", { ...BASE_BODY, ptoDaysOverride: 32_768 }),
      toCase("maxLoanAmountOverride above max", { ...BASE_BODY, maxLoanAmountOverride: 2_147_483_648 }),
      toCase("null quota is refused", { ...BASE_BODY, quota: null }),
      toCase("null incentivePerContainer is refused", { ...BASE_BODY, incentivePerContainer: null }),
      toCase("null deductionCapPct is refused", { ...BASE_BODY, deductionCapPct: null }),
      toCase("null restWeekday is refused", { ...BASE_BODY, restWeekday: null }),
      toCase("null ptoDaysOverride is refused", { ...BASE_BODY, ptoDaysOverride: null }),
      toCase("null maxLoanAmountOverride is refused", { ...BASE_BODY, maxLoanAmountOverride: null }),
      toCase("restWeekday below zero", { ...BASE_BODY, restWeekday: -1 }),
      toCase("restWeekday above six", { ...BASE_BODY, restWeekday: 7 }),
      toCase("year zero effectiveFrom", { ...BASE_BODY, effectiveFrom: "0000-01-01" }),
      toCase("unknown employee with bad body reports validation", { ...BASE_BODY, baseRate: -1 }, { employeeId: UNKNOWN_ID }),
      toCase("unknown employee", BASE_BODY, { employeeId: UNKNOWN_ID }),
      toCase("null employee id", BASE_BODY, { employeeId: null }),
    ],
    races: [
      {
        name: "two plans for one employee with second starting later",
        setup: [CLEAR_WASHER_PLANS],
        first: toPlanCall("2026-06-01"),
        second: toPlanCall("2026-07-01"),
      },
      {
        name: "two plans for one employee with second starting earlier",
        setup: [CLEAR_WASHER_PLANS],
        first: toPlanCall("2026-07-01"),
        second: toPlanCall("2026-06-01"),
      },
    ],
  },
};
