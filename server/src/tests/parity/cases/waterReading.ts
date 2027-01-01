import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toSettingStatement } from "./support/toSettingStatement.ts";
import { toWaterReadingStatement } from "./support/toWaterReadingStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER };

const NOW = "2026-06-15T04:00:00.000Z";

const CLEAR = ["delete from public.water_readings", "delete from public.settings where key = 'water.tdsRangePpm'"];

const toRangeStatement = (value: TJsonObject, effectiveFrom = "2026-01-01T00:00:00.000Z") =>
  toSettingStatement({ key: "water.tdsRangePpm", value, effectiveFrom });

const RANGE = toRangeStatement({ min: 5, max: 10 });
const HIGH_RANGE = { min: 20, max: 30 };

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...CLEAR, ...setup],
  now: NOW,
  ...actor,
});

const toCreateCase = (name: string, body: TJson, { setup = [RANGE], actor }: TCaseOptions = {}) => toCase(name, { body }, { setup, actor });

const toHolderActor = (workspace: string) => ({ actorId: WASHER_ID, workspace });

const HOLDERS = [
  { code: "inventory.logs", actor: toHolderActor("staff") },
  { code: "inventory.view", actor: toHolderActor("owner") },
  { code: "inventory.manage", actor: toHolderActor("owner") },
];

const CREATE_CASES = [
  toCreateCase("a reading inside the range", { tds: 7, ph: 7 }),
  ...[4.99, 5, 10, 10.01, 10.004, 10.005].map((tds) => toCreateCase(`tds ${tds} against a range of 5 to 10`, { tds })),
  toCreateCase("no range is set", { tds: 7 }, { setup: [] }),
  toCreateCase("a range with only a minimum, reading below", { tds: 7 }, { setup: [toRangeStatement({ min: 20 })] }),
  toCreateCase("a range with only a maximum, reading above", { tds: 7 }, { setup: [toRangeStatement({ max: 5 })] }),
  toCreateCase("a range that starts exactly now", { tds: 7 }, { setup: [toRangeStatement(HIGH_RANGE, NOW)] }),
  toCreateCase("a range that starts 1 ms after now", { tds: 7 }, { setup: [toRangeStatement(HIGH_RANGE, "2026-06-15T04:00:00.001Z")] }),
  toCreateCase("the newest of two ranges counts", { tds: 7 }, { setup: [RANGE, toRangeStatement(HIGH_RANGE, "2026-06-01T00:00:00.000Z")] }),
  ...[0, 999_999.99, 1_000_000, -0.01].map((tds) => toCreateCase(`tds of ${tds}`, { tds })),
  toCreateCase("tds as text", { tds: "7" }),
  toCreateCase("a null tds", { tds: null }),
  toCreateCase("no tds", { ph: 7 }),
  ...[0, 14, 14.01, -0.01].map((ph) => toCreateCase(`ph of ${ph}`, { tds: 7, ph })),
  toCreateCase("ph as text", { tds: 7, ph: "7" }),
  toCreateCase("a null ph", { tds: 7, ph: null }),
  toCreateCase("no ph", { tds: 7 }),
  toCreateCase("a bad tds and ph", { tds: -1, ph: 15 }),
  toCreateCase("a list as the body", []),
  toCreateCase("a text as the body", "water"),
  toCreateCase("a null body", null),
  ...HOLDERS.map(({ code, actor }) => toCreateCase(`an employee with only ${code}`, { tds: 7 }, { setup: [...toHolderStatements([code]), RANGE], actor })),
];

const HISTORY = [
  `update public.employees set active = false where id = '${WASHER_ID}'`,
  toWaterReadingStatement({ n: 1, at: "2026-06-09T15:59:59.999Z", tds: 1 }),
  toWaterReadingStatement({ n: 2, at: "2026-06-09T16:00:00.000Z", tds: 5.25, ph: 6.5, loggedBy: WASHER_ID, createdAt: "2026-06-09T17:00:00.000Z" }),
  toWaterReadingStatement({ n: 3, at: "2026-06-10T15:59:59.999Z", tds: 3 }),
  toWaterReadingStatement({ n: 4, at: "2026-06-10T16:00:00.000Z", tds: 4 }),
  toWaterReadingStatement({ n: 5, at: "2026-06-12T15:59:59.999Z", tds: 5 }),
  toWaterReadingStatement({ n: 6, at: "2026-06-12T16:00:00.000Z", tds: 6 }),
];

const RANGE_HISTORY = [
  toRangeStatement({ min: 0, max: 10 }),
  toRangeStatement({ min: 0, max: 20 }, "2026-06-05T00:00:00.000Z"),
  toRangeStatement({ min: 15, max: 20 }, "2026-06-10T00:00:00.000Z"),
  ...["2025-12-01T00:00:00.000Z", "2026-06-04T23:59:59.999Z", "2026-06-05T00:00:00.000Z", "2026-06-11T00:00:00.000Z"].map((at, index) =>
    toWaterReadingStatement({ n: index + 1, at, tds: 12 })
  ),
];

const AT = "2026-06-10T01:00:00.000Z";

const CROSSED = [
  toWaterReadingStatement({ n: 1, at: AT, tds: 1, createdAt: "2026-06-10T03:00:00.000Z" }),
  toWaterReadingStatement({ n: 2, at: AT, tds: 2, createdAt: "2026-06-10T02:00:00.000Z" }),
];

const TIED = [5, 2, 4, 1, 3].map((n) => toWaterReadingStatement({ n, at: AT, tds: n }));

const toListCase = (name: string, query: TJson, setup: readonly string[] = HISTORY) => toCase(name, { query }, { setup });

const DAYS = { from: "2026-06-10", to: "2026-06-12" };

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...CLEAR, ...HISTORY], now: NOW })),
  toListCase("every reading, newest first", {}),
  toListCase("no readings", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("from one day", { from: DAYS.from }),
  toListCase("to one day", { to: DAYS.to }),
  toListCase("between two days", DAYS),
  toListCase("one day", { from: "2026-06-10", to: "2026-06-10" }),
  toListCase("the days reversed", { from: DAYS.to, to: DAYS.from }),
  toListCase("a filtered page keeps the filtered total", { ...DAYS, page: 2, pageSize: 1 }),
  toListCase("empty from and to", { from: "", to: "" }),
  toListCase("null from and to", { from: null, to: null }),
  ...["june", "2026-02-30", "0000-01-01", 5].flatMap((date) => [toListCase(`from as ${date}`, { from: date }), toListCase(`to as ${date}`, { to: date })]),
  toListCase("a bad from and to", { from: "x", to: "y" }),
  toListCase("a bad page and from", { page: 0, from: "x" }),
  toListCase("a bad q and to", { q: "a".repeat(101), to: "y" }),
  toListCase("each reading has the range of its own time", {}, RANGE_HISTORY),
  toListCase("equal times are ordered by id and not by creation", {}, CROSSED),
  ...[1, 2, 3].map((page) => toListCase(`page ${page} of readings at one instant`, { page, pageSize: 2 }, TIED)),
  ...HOLDERS.map(({ code, actor }) => toCase(`an employee with only ${code}`, { query: {} }, { setup: [...toHolderStatements([code]), ...HISTORY], actor })),
];

const toCreateCall = (tds: number): TRaceCall => ({ fn: "create_water_reading", args: { body: { tds } }, now: NOW, ...AS_OWNER });

export const waterReadingCases: TCasesByFunction = {
  list_water_readings: {
    ...rpcContract.list_water_readings,
    cases: LIST_CASES,
    races: [],
  },
  create_water_reading: {
    ...rpcContract.create_water_reading,
    cases: CREATE_CASES,
    races: [{ name: "two readings at once", setup: [...CLEAR, RANGE], first: toCreateCall(7), second: toCreateCall(12) }],
  },
};
