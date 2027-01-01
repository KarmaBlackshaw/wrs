import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";

const JUNE_MIDDAY = "2026-06-15T04:00:00.000Z";

const toSettingStatement = ({ key, value, effectiveFrom }: { key: string; value: TJson; effectiveFrom: string }) =>
  `insert into public.settings (key, value, effective_from) values ('${key}', '${JSON.stringify(value)}'::jsonb, '${effectiveFrom}'::timestamptz)`;

const toWriteCase = (name: string, body: TJson, options?: { now?: string; setup?: readonly string[] }) => ({
  name,
  args: { body },
  ...AS_OWNER,
  ...options,
});

const toSettingCall = (body: TJsonObject): TRaceCall => ({ fn: "create_setting", args: { body }, actorId: OWNER_ID, workspace: "owner" });

const BASE_RATE = { rider: 60_000, cashier: 50_000, washer: 45_000, helper: 40_000 };

export const settingCases: TCasesByFunction = {
  list_settings: {
    ...rpcContract.list_settings,
    races: [],
    cases: [
      {
        name: "row effective exactly now is current",
        args: {},
        now: "2026-06-01T00:00:00.000Z",
        setup: [toSettingStatement({ key: "pto.daysPerYear", value: 9, effectiveFrom: "2026-06-01T00:00:00.000Z" })],
        ...AS_OWNER,
      },
      {
        name: "row effective one millisecond later is still future",
        args: {},
        now: "2026-06-01T00:00:00.000Z",
        setup: [toSettingStatement({ key: "pto.daysPerYear", value: 9, effectiveFrom: "2026-06-01T00:00:00.001Z" })],
        ...AS_OWNER,
      },
      {
        name: "future row stays in history without replacing current",
        args: {},
        now: JUNE_MIDDAY,
        setup: [
          toSettingStatement({ key: "rider.dailyQuota", value: 110, effectiveFrom: "2026-05-01T16:00:00.000Z" }),
          toSettingStatement({ key: "rider.dailyQuota", value: 140, effectiveFrom: "2026-07-01T16:00:00.000Z" }),
        ],
        ...AS_OWNER,
      },
      {
        name: "key with no row has null value and empty history",
        args: {},
        now: JUNE_MIDDAY,
        setup: ["delete from public.settings where key = 'pto.daysPerYear'"],
        ...AS_OWNER,
      },
      {
        name: "unknown key in the table is left out",
        args: {},
        now: JUNE_MIDDAY,
        setup: [toSettingStatement({ key: "unknown.setting", value: 42, effectiveFrom: "2026-01-01T00:00:00.000Z" })],
        ...AS_OWNER,
      },
      {
        name: "rows just before and at Manila midnight have different dates",
        args: {},
        now: "2026-05-31T15:59:59.999Z",
        setup: [
          toSettingStatement({ key: "labTest.reminderDays", value: 10, effectiveFrom: "2026-05-31T15:59:59.999Z" }),
          toSettingStatement({ key: "labTest.reminderDays", value: 12, effectiveFrom: "2026-05-31T16:00:00.000Z" }),
        ],
        ...AS_OWNER,
      },
      {
        name: "at Manila midnight the new day row becomes current",
        args: {},
        now: "2026-05-31T16:00:00.000Z",
        setup: [
          toSettingStatement({ key: "labTest.reminderDays", value: 10, effectiveFrom: "2026-05-31T15:59:59.999Z" }),
          toSettingStatement({ key: "labTest.reminderDays", value: 12, effectiveFrom: "2026-05-31T16:00:00.000Z" }),
        ],
        ...AS_OWNER,
      },
    ],
  },
  create_setting: {
    ...rpcContract.create_setting,
    cases: [
      toWriteCase("rider.dailyQuota", { key: "rider.dailyQuota", effectiveFrom: "2026-06-15", value: 120 }, { now: JUNE_MIDDAY }),
      toWriteCase("rider.dailyQuota at zero", { key: "rider.dailyQuota", effectiveFrom: "2026-06-15", value: 0 }, { now: JUNE_MIDDAY }),
      toWriteCase("rider.dailyQuota below zero", { key: "rider.dailyQuota", effectiveFrom: "2026-06-15", value: -1 }),
      toWriteCase("rider.dailyQuota fractional", { key: "rider.dailyQuota", effectiveFrom: "2026-06-15", value: 1.5 }),
      toWriteCase("rider.incentivePerContainer", { key: "rider.incentivePerContainer", effectiveFrom: "2026-06-15", value: 600 }, { now: JUNE_MIDDAY }),
      toWriteCase("rider.incentivePerContainer at max", { key: "rider.incentivePerContainer", effectiveFrom: "2026-06-15", value: 2_147_483_647 }),
      toWriteCase("rider.incentivePerContainer above max", { key: "rider.incentivePerContainer", effectiveFrom: "2026-06-15", value: 2_147_483_648 }),
      toWriteCase("pay.frequency", { key: "pay.frequency", effectiveFrom: "2026-06-15", value: "weekly" }, { now: JUNE_MIDDAY }),
      toWriteCase("pay.baseRate", { key: "pay.baseRate", effectiveFrom: "2026-06-15", value: BASE_RATE }, { now: JUNE_MIDDAY }),
      toWriteCase("pay.baseRate at limits", {
        key: "pay.baseRate",
        effectiveFrom: "2026-06-15",
        value: { rider: 0, cashier: 2_147_483_647, washer: 0, helper: 0 },
      }),
      toWriteCase("pay.baseRate above max", {
        key: "pay.baseRate",
        effectiveFrom: "2026-06-15",
        value: { ...BASE_RATE, rider: 2_147_483_648 },
      }),
      toWriteCase("pay.deductionCapPct", { key: "pay.deductionCapPct", effectiveFrom: "2026-06-15", value: 33.33 }, { now: JUNE_MIDDAY }),
      toWriteCase("pay.deductionCapPct at zero", { key: "pay.deductionCapPct", effectiveFrom: "2026-06-15", value: 0 }),
      toWriteCase("pay.deductionCapPct at hundred", { key: "pay.deductionCapPct", effectiveFrom: "2026-06-15", value: 100 }),
      toWriteCase("pay.deductionCapPct above hundred", { key: "pay.deductionCapPct", effectiveFrom: "2026-06-15", value: 100.01 }),
      toWriteCase("pay.deductionCapPct below zero", { key: "pay.deductionCapPct", effectiveFrom: "2026-06-15", value: -0.01 }),
      toWriteCase("loan.interestRatePct", { key: "loan.interestRatePct", effectiveFrom: "2026-06-15", value: 2.5 }, { now: JUNE_MIDDAY }),
      toWriteCase("loan.interestRatePct at zero", { key: "loan.interestRatePct", effectiveFrom: "2026-06-15", value: 0 }),
      toWriteCase("loan.interestRatePct below zero", { key: "loan.interestRatePct", effectiveFrom: "2026-06-15", value: -0.01 }),
      toWriteCase("loan.interestMethod", { key: "loan.interestMethod", effectiveFrom: "2026-06-15", value: "diminishing" }, { now: JUNE_MIDDAY }),
      toWriteCase("loan.maxAmount", { key: "loan.maxAmount", effectiveFrom: "2026-06-15", value: 2_000_000 }, { now: JUNE_MIDDAY }),
      toWriteCase("loan.maxAmount above max", { key: "loan.maxAmount", effectiveFrom: "2026-06-15", value: 2_147_483_648 }),
      toWriteCase("loan.maxTermMonths", { key: "loan.maxTermMonths", effectiveFrom: "2026-06-15", value: 12 }, { now: JUNE_MIDDAY }),
      toWriteCase("loan.maxTermMonths at minimum", { key: "loan.maxTermMonths", effectiveFrom: "2026-06-15", value: 1 }),
      toWriteCase("loan.maxTermMonths below minimum", { key: "loan.maxTermMonths", effectiveFrom: "2026-06-15", value: 0 }),
      toWriteCase("customer.creditLimit", { key: "customer.creditLimit", effectiveFrom: "2026-06-15", value: 75_000 }, { now: JUNE_MIDDAY }),
      toWriteCase("customer.creditLimit above max", { key: "customer.creditLimit", effectiveFrom: "2026-06-15", value: 2_147_483_648 }),
      toWriteCase("void.approvalThreshold", { key: "void.approvalThreshold", effectiveFrom: "2026-06-15", value: 60_000 }, { now: JUNE_MIDDAY }),
      toWriteCase("void.approvalThreshold above max", { key: "void.approvalThreshold", effectiveFrom: "2026-06-15", value: 2_147_483_648 }),
      toWriteCase("water.tdsRangePpm", { key: "water.tdsRangePpm", effectiveFrom: "2026-06-15", value: { min: 5, max: 15 } }, { now: JUNE_MIDDAY }),
      toWriteCase("water.tdsRangePpm max equal to min", { key: "water.tdsRangePpm", effectiveFrom: "2026-06-15", value: { min: 10, max: 10 } }),
      toWriteCase("water.tdsRangePpm max below min", { key: "water.tdsRangePpm", effectiveFrom: "2026-06-15", value: { min: 10, max: 9 } }),
      toWriteCase("water.tdsRangePpm negative min", { key: "water.tdsRangePpm", effectiveFrom: "2026-06-15", value: { min: -1, max: 10 } }),
      toWriteCase("labTest.reminderDays", { key: "labTest.reminderDays", effectiveFrom: "2026-06-15", value: 14 }, { now: JUNE_MIDDAY }),
      toWriteCase("labTest.reminderDays at zero", { key: "labTest.reminderDays", effectiveFrom: "2026-06-15", value: 0 }),
      toWriteCase("labTest.reminderDays below zero", { key: "labTest.reminderDays", effectiveFrom: "2026-06-15", value: -1 }),
      toWriteCase("digest.sendTime", { key: "digest.sendTime", effectiveFrom: "2026-06-15", value: "08:30" }, { now: JUNE_MIDDAY }),
      toWriteCase("digest.sendTime at bounds", { key: "digest.sendTime", effectiveFrom: "2026-06-15", value: "23:59" }),
      toWriteCase("digest.sendTime invalid hour", { key: "digest.sendTime", effectiveFrom: "2026-06-15", value: "24:00" }),
      toWriteCase("pto.daysPerYear", { key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: 7 }, { now: JUNE_MIDDAY }),
      toWriteCase("pto.daysPerYear at zero", { key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: 0 }),
      toWriteCase("pto.daysPerYear below zero", { key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: -1 }),
      toWriteCase("same key and date replaces existing value", { key: "pto.daysPerYear", effectiveFrom: "2025-01-01", value: 8 }, { now: JUNE_MIDDAY }),
      toWriteCase("past date", { key: "pto.daysPerYear", effectiveFrom: "2026-06-14", value: 6 }, { now: JUNE_MIDDAY }),
      toWriteCase("today date", { key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: 6 }, { now: JUNE_MIDDAY }),
      toWriteCase("future date stays out of current value", { key: "pto.daysPerYear", effectiveFrom: "2026-06-16", value: 11 }, { now: JUNE_MIDDAY }),
      toWriteCase("year zero date", { key: "pto.daysPerYear", effectiveFrom: "0000-01-01", value: 5 }),
      toWriteCase("unknown key", { key: "unknown.setting", effectiveFrom: "2026-06-15", value: 1 }),
      toWriteCase("bad date with bad value", { key: "pto.daysPerYear", effectiveFrom: "not-a-date", value: -1 }),
    ],
    races: [
      {
        name: "two writes for the same key and date",
        first: toSettingCall({ key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: 8 }),
        second: toSettingCall({ key: "pto.daysPerYear", effectiveFrom: "2026-06-15", value: 12 }),
      },
    ],
  },
};
