import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CLEAR_STOCK } from "./support/clearStock.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { toConsumableId } from "./support/toConsumableId.ts";
import { toConsumableStatement } from "./support/toConsumableStatement.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toMaintenanceLogStatement } from "./support/toMaintenanceLogStatement.ts";
import { toMeterReadingStatement } from "./support/toMeterReadingStatement.ts";
import { toStockEntryStatement } from "./support/toStockEntryStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER; now?: string };

type TItem = { n: number; intervalLiters?: number; intervalDays?: number; createdAt?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const AFTER_NOW = "2026-06-15T04:00:00.001Z";
const AT = "2026-06-15T03:00:00.000Z";
const BEFORE_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MIDNIGHT = "2026-06-15T16:00:00.000Z";

const CLEAR = ["delete from public.maintenance_logs", "delete from public.meter_readings", ...CLEAR_STOCK];

const METER_2000 = toMeterReadingStatement({ n: 1, liters: 2000 });

const toItem = ({ n, ...item }: TItem) => toConsumableStatement({ n, kind: "maintenance", ...item });

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...CLEAR, ...setup],
  now,
  ...actor,
});

const toHolderCase = (code: string, { args, setup, workspace }: { args: TJsonObject; setup: readonly string[]; workspace: string }) =>
  toCase(`an employee with only ${code}`, args, {
    setup: [...toHolderStatements([code]), ...setup],
    actor: { actorId: WASHER_ID, workspace },
  });

const toListCase = (name: string, setup: readonly string[], now?: string) => toCase(name, {}, { setup, now });

const LITRES_SINCE = [799, 800, 801, 999, 1000, 1001];

const LITRE_LIMITS = [
  METER_2000,
  ...LITRES_SINCE.flatMap((since, index) => [
    toItem({ n: index + 1, intervalLiters: 1000 }),
    toMaintenanceLogStatement({ n: index + 1, consumable: index + 1, meterLiters: 2000 - since }),
  ]),
];

const DAY_STARTS = ["2026-06-07T16:00:00.000Z", "2026-06-06T16:00:00.000Z", "2026-06-05T16:00:00.000Z", "2026-06-04T16:00:00.000Z", "2026-06-03T16:00:00.000Z"];

const DAY_LIMITS = DAY_STARTS.flatMap((at, index) => [
  toItem({ n: index + 1, intervalDays: 10 }),
  toMaintenanceLogStatement({ n: index + 1, consumable: index + 1, at }),
]);

const AROUND_MIDNIGHT = [
  toItem({ n: 1, intervalDays: 10 }),
  toItem({ n: 2, intervalDays: 10 }),
  toMaintenanceLogStatement({ n: 1, consumable: 1, at: "2026-06-07T15:59:59.999Z" }),
  toMaintenanceLogStatement({ n: 2, consumable: 2, at: "2026-06-07T16:00:00.000Z" }),
];

const MIXED_LIMITS = [
  METER_2000,
  toItem({ n: 1, intervalLiters: 1000, intervalDays: 10 }),
  toItem({ n: 2, intervalLiters: 1000, intervalDays: 10 }),
  toMaintenanceLogStatement({ n: 1, consumable: 1, meterLiters: 1200, at: "2026-06-04T16:00:00.000Z" }),
  toMaintenanceLogStatement({ n: 2, consumable: 2, meterLiters: 1000, at: "2026-06-06T16:00:00.000Z" }),
];

const MISSING_VALUES = [
  METER_2000,
  toItem({ n: 1, intervalLiters: 1000, intervalDays: 10 }),
  toItem({ n: 2 }),
  toItem({ n: 3, intervalLiters: 0, intervalDays: 0 }),
  toItem({ n: 4, intervalLiters: 1000 }),
  toMaintenanceLogStatement({ n: 2, consumable: 2, meterLiters: 100 }),
  toMaintenanceLogStatement({ n: 3, consumable: 3, meterLiters: 100 }),
  toMaintenanceLogStatement({ n: 4, consumable: 4, meterLiters: 2001 }),
];

const NO_METER = [toItem({ n: 1, intervalLiters: 1000 }), toMaintenanceLogStatement({ n: 1, meterLiters: 500 })];

const AT_NOW = [
  toMeterReadingStatement({ n: 1, liters: 1800 }),
  toMeterReadingStatement({ n: 2, liters: 2000, at: NOW }),
  toMeterReadingStatement({ n: 3, liters: 3000, at: AFTER_NOW }),
  toItem({ n: 1, intervalLiters: 1000, intervalDays: 10 }),
  toItem({ n: 2, intervalLiters: 1000, intervalDays: 10 }),
  toMaintenanceLogStatement({ n: 1, consumable: 1, meterLiters: 1500, at: NOW }),
  toMaintenanceLogStatement({ n: 2, consumable: 1, meterLiters: 100, at: AFTER_NOW }),
  toMaintenanceLogStatement({ n: 3, consumable: 2, meterLiters: 100, at: AFTER_NOW }),
];

const LOG_TIES = [
  METER_2000,
  toItem({ n: 1, intervalLiters: 1000 }),
  toItem({ n: 2, intervalLiters: 1000 }),
  toItem({ n: 3, intervalLiters: 1000 }),
  toMaintenanceLogStatement({ n: 1, consumable: 1, meterLiters: 1900, at: AT, createdAt: "2026-06-15T03:30:00.000Z" }),
  toMaintenanceLogStatement({ n: 2, consumable: 1, meterLiters: 100, at: AT, createdAt: AT }),
  toMaintenanceLogStatement({ n: 3, consumable: 2, meterLiters: 100, at: AT }),
  toMaintenanceLogStatement({ n: 4, consumable: 2, meterLiters: 1900, at: AT }),
  toMaintenanceLogStatement({ n: 5, consumable: 3, meterLiters: 1900, at: AT, createdAt: "2026-06-01T00:00:00.000Z" }),
  toMaintenanceLogStatement({ n: 6, consumable: 3, meterLiters: 100, at: "2026-06-02T00:00:00.000Z", createdAt: "2026-06-14T00:00:00.000Z" }),
];

const OTHER_KINDS = [
  toItem({ n: 1 }),
  toConsumableStatement({ n: 2, kind: "general" }),
  toConsumableStatement({ n: 3, kind: "per_unit" }),
  toMaintenanceLogStatement({ n: 2, consumable: 2 }),
  toMaintenanceLogStatement({ n: 3, consumable: 3 }),
];

const ITEM_ORDER = [toItem({ n: 2 }), toItem({ n: 1 }), toItem({ n: 3, createdAt: "2025-12-31T00:00:00.000Z" })];

const LIST_CASES = [
  toListCase("litres around the interval", LITRE_LIMITS),
  toListCase("days around the interval by Manila date", DAY_LIMITS),
  toListCase("logs on both sides of Manila midnight, just before midnight", AROUND_MIDNIGHT, BEFORE_MIDNIGHT),
  toListCase("logs on both sides of Manila midnight, at midnight", AROUND_MIDNIGHT, MIDNIGHT),
  toListCase("one limit due and the other overdue", MIXED_LIMITS),
  toListCase("no log, no interval, an interval of zero and a meter below the log", MISSING_VALUES),
  toListCase("no meter reading", NO_METER),
  toListCase("logs and readings at now and just after", AT_NOW),
  toListCase("logs at one time", LOG_TIES),
  toListCase("other kinds are left out", OTHER_KINDS),
  toListCase("items by creation and then by id", ITEM_ORDER),
  toHolderCase("inventory.logs", { args: {}, setup: LITRE_LIMITS, workspace: "staff" }),
];

const toEntries = (qtys: readonly number[], consumable = 1) =>
  qtys.map((qty, index) => toStockEntryStatement({ n: consumable * 100 + index, consumable, qty }));

const SHELF = [
  METER_2000,
  toItem({ n: 1, intervalLiters: 1000, intervalDays: 10 }),
  toItem({ n: 2, intervalLiters: 1000, intervalDays: 10 }),
  toConsumableStatement({ n: 3, kind: "general" }),
  ...toEntries([5], 2),
];

const STOCKED = [...SHELF, ...toEntries([1])];

const LOGGED = [...STOCKED, toMaintenanceLogStatement({ n: 1, meterLiters: 1000, at: "2026-06-10T00:00:00.000Z" })];

const UNKNOWN_CONSUMABLE_ID = toConsumableId(999);

const BODY: TJsonObject = { consumableId: toConsumableId(1), at: AT, meterLiters: 1500 };

const toFraction = (digits: number) => `2026-06-15T03:00:00.${"1".repeat(digits)}Z`;

const toCreateCase = (name: string, body: TJson, setup: readonly string[] = STOCKED) => toCase(name, { body }, { setup });

const toBodyCase = (name: string, changes: TJsonObject, setup?: readonly string[]) => toCreateCase(name, { ...BODY, ...changes }, setup);

const CREATE_CASES = [
  toCreateCase("a replacement", BODY),
  toCreateCase("a replacement with nothing on hand", BODY, SHELF),
  toCreateCase("a replacement with less than nothing on hand", BODY, [...SHELF, ...toEntries([-1])]),
  toBodyCase("a time with four decimals is cut", { at: "2026-06-15T03:00:00.1239Z" }),
  toBodyCase("a time that rounds into the next second", { at: "2026-06-15T03:00:00.9999999Z" }),
  toBodyCase("a time of 149 characters", { at: toFraction(128) }),
  toBodyCase("a time of 150 characters", { at: toFraction(129) }),
  toBodyCase("a time too long for Postgres on an unknown consumable", { consumableId: UNKNOWN_CONSUMABLE_ID, at: toFraction(129) }),
  toBodyCase("a time without seconds", { at: "2026-06-15T03:00Z" }),
  toBodyCase("a time with an offset", { at: "2026-06-15T11:00:00+08:00" }),
  toBodyCase("a time after now", { at: AFTER_NOW }, LOGGED),
  toBodyCase("a time before the last log", { at: "2026-06-01T00:00:00.000Z" }, LOGGED),
  toBodyCase("the highest meter litres", { meterLiters: 2_147_483_647 }),
  toBodyCase("one above the highest meter litres", { meterLiters: 2_147_483_648 }),
  toBodyCase("an unknown consumable", { consumableId: UNKNOWN_CONSUMABLE_ID }),
  toBodyCase("a consumable of another kind", { consumableId: toConsumableId(3) }),
  toBodyCase("a consumable id in capitals", { consumableId: toConsumableId(1).toUpperCase() }),
  toBodyCase("an unknown consumable and a bad time", { consumableId: UNKNOWN_CONSUMABLE_ID, at: "today" }),
  toBodyCase("a bad consumable and time", { consumableId: "x", at: "today" }),
  toBodyCase("a bad consumable and meter litres", { consumableId: "x", meterLiters: -1 }),
  toBodyCase("a bad time and meter litres", { at: "today", meterLiters: -1 }),
  toHolderCase("inventory.logs", { args: { body: BODY }, setup: STOCKED, workspace: "staff" }),
];

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toLogCall = (changes: TJsonObject = {}) => toCall("create_maintenance_log", { body: { ...BODY, ...changes } });

const FIRST_LOG = toLogCall();

const TAKE = toCall("create_stock_entry", { body: { kind: "stock_take", consumableId: toConsumableId(1), counted: 4, reason: "Count" } });

const MAKE_GENERAL = toCall("update_consumable", { id: toConsumableId(1), body: { kind: "general" } });

const MAKE_MAINTENANCE = toCall("update_consumable", { id: toConsumableId(3), body: { kind: "maintenance" } });

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: [...CLEAR, ...STOCKED], first, second });

export const maintenanceCases: TCasesByFunction = {
  list_maintenance: {
    ...rpcContract.list_maintenance,
    cases: LIST_CASES,
    races: [],
  },
  create_maintenance_log: {
    ...rpcContract.create_maintenance_log,
    cases: CREATE_CASES,
    races: [
      toRace("two replacements of one item", FIRST_LOG, toLogCall({ at: "2026-06-15T02:00:00.000Z", meterLiters: 1600 })),
      toRace("the same replacement twice", FIRST_LOG, FIRST_LOG),
      toRace("a replacement and then a stock take", FIRST_LOG, TAKE),
      toRace("a stock take and then a replacement", TAKE, FIRST_LOG),
      toRace("a change of kind and then a replacement", MAKE_GENERAL, FIRST_LOG),
      toRace("a replacement and then a change of kind", FIRST_LOG, MAKE_GENERAL),
      toRace("a change to maintenance and then a replacement", MAKE_MAINTENANCE, toLogCall({ consumableId: toConsumableId(3) })),
      toRace("another item does not wait", FIRST_LOG, toLogCall({ consumableId: toConsumableId(2) })),
    ],
  },
};
