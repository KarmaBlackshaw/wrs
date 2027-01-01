import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { WASHER_ID } from "./support/employeeIds.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toMeterReadingStatement } from "./support/toMeterReadingStatement.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: typeof AS_OWNER };

const NOW = "2026-06-15T04:00:00.000Z";
const EARLIER = "2026-06-15T01:00:00.000Z";
const LATER = "2026-06-15T07:00:00.000Z";
const BEFORE_DAY = "2026-06-14T15:59:59.999Z";
const DAY_START = "2026-06-14T16:00:00.000Z";
const DAY_END = "2026-06-15T15:59:59.999Z";
const NEXT_DAY = "2026-06-15T16:00:00.000Z";

const CLEAR = ["delete from public.meter_readings"];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER }: TCaseOptions = {}) => ({
  name,
  args,
  setup: [...CLEAR, ...setup],
  now: NOW,
  ...actor,
});

const toHolderCase = (code: string, { args, setup, workspace }: { args: TJsonObject; setup: readonly string[]; workspace: string }) =>
  toCase(`an employee with only ${code}`, args, {
    setup: [...toHolderStatements([code]), ...setup],
    actor: { actorId: WASHER_ID, workspace },
  });

const LAST_100 = [toMeterReadingStatement({ n: 1, liters: 100 })];

const AROUND_NOW = [toMeterReadingStatement({ n: 1, liters: 100, at: EARLIER }), toMeterReadingStatement({ n: 2, liters: 300, at: LATER })];

const NEWEST_CREATED_FIRST = [
  toMeterReadingStatement({ n: 1, liters: 300, at: "2026-06-10T00:00:00.000Z", createdAt: "2026-06-01T00:00:00.000Z" }),
  toMeterReadingStatement({ n: 2, liters: 100, at: "2026-06-09T00:00:00.000Z", createdAt: "2026-06-12T00:00:00.000Z" }),
];

const EQUAL_AT = [
  toMeterReadingStatement({ n: 1, liters: 300, at: EARLIER, createdAt: "2026-06-15T02:00:00.000Z" }),
  toMeterReadingStatement({ n: 2, liters: 100, at: EARLIER, createdAt: "2026-06-15T01:00:00.000Z" }),
];

const EQUAL_TIMES = [toMeterReadingStatement({ n: 1, liters: 100, at: EARLIER }), toMeterReadingStatement({ n: 2, liters: 300, at: EARLIER })];

const toCreateCase = (name: string, body: TJson, setup: readonly string[] = LAST_100) => toCase(name, { body }, { setup });

const CREATE_CASES = [
  toCreateCase("the first reading", { liters: 100 }, []),
  toCreateCase("a first reading of zero", { liters: 0 }, []),
  toCreateCase("a reading equal to the last", { liters: 100 }),
  toCreateCase("a reading one below the last", { liters: 99 }),
  toCreateCase("a reading one above the last", { liters: 101 }),
  toCreateCase("a replaced meter that starts again at zero", { liters: 0 }, [toMeterReadingStatement({ n: 1, liters: 5000 })]),
  toCreateCase("the highest reading", { liters: 2_147_483_647 }),
  toCreateCase("one above the highest reading", { liters: 2_147_483_648 }),
  toCreateCase("a fraction of a litre", { liters: 100.5 }),
  toCreateCase("litres as text", { liters: "100" }),
  toCreateCase("null litres", { liters: null }),
  toCreateCase("no litres", {}),
  toCreateCase("below a newer reading and above the older one", { liters: 200 }, AROUND_NOW),
  toCreateCase("above a reading dated after now", { liters: 400 }, AROUND_NOW),
  toCreateCase("the newest by time was created first", { liters: 200 }, NEWEST_CREATED_FIRST),
  toCreateCase("two readings at one time, the later created decides", { liters: 200 }, EQUAL_AT),
  toCreateCase("two readings at one time and creation, the higher id decides", { liters: 200 }, EQUAL_TIMES),
  toHolderCase("inventory.logs", { args: { body: { liters: 101 } }, setup: LAST_100, workspace: "staff" }),
  toHolderCase("inventory.view", { args: { body: { liters: 101 } }, setup: LAST_100, workspace: "owner" }),
  toHolderCase("inventory.manage", { args: { body: { liters: 101 } }, setup: LAST_100, workspace: "owner" }),
];

const DAYS = [
  toMeterReadingStatement({ n: 1, liters: 10, at: BEFORE_DAY }),
  toMeterReadingStatement({ n: 2, liters: 20, at: DAY_START }),
  toMeterReadingStatement({ n: 3, liters: 30, at: DAY_END }),
  toMeterReadingStatement({ n: 4, liters: 40, at: NEXT_DAY }),
];

const TIED = [5, 2, 4, 1, 3].map((n) => toMeterReadingStatement({ n, liters: n }));

const toListCase = (name: string, query: TJson, setup: readonly string[] = DAYS) => toCase(name, { query }, { setup });

const LIST_CASES = [
  ...toPageQueryCases({ numberSearch: 5 }).map((written) => ({ ...written, setup: [...CLEAR, ...DAYS], now: NOW })),
  toListCase("every reading, newest first", {}),
  toListCase("no readings", {}, []),
  toListCase("q does not filter", { q: "nothing matches this" }),
  toListCase("the readings of one Manila day", { date: "2026-06-15" }),
  toListCase("the second page of one day", { date: "2026-06-15", page: 2, pageSize: 1 }),
  toListCase("an empty date", { date: "" }),
  toListCase("a null date", { date: null }),
  toListCase("a date that is not a date", { date: "today" }),
  toListCase("a date that does not exist", { date: "2026-02-30" }),
  toListCase("a bad page and date", { page: 0, date: "today" }),
  toListCase("a bad q and date", { q: "a".repeat(101), date: "today" }),
  toListCase("the newest by time was created first", {}, NEWEST_CREATED_FIRST),
  toListCase("readings at one time, by creation", {}, EQUAL_AT),
  toListCase("the first page of readings at one instant", { pageSize: 2 }, TIED),
  toListCase("the second page of readings at one instant", { page: 2, pageSize: 2 }, TIED),
  toListCase("the last page of readings at one instant", { page: 3, pageSize: 2 }, TIED),
  toHolderCase("inventory.logs", { args: {}, setup: DAYS, workspace: "staff" }),
  toHolderCase("inventory.view", { args: {}, setup: DAYS, workspace: "owner" }),
  toHolderCase("inventory.manage", { args: {}, setup: DAYS, workspace: "owner" }),
];

const toReadingCall = (liters: number): TRaceCall => ({ fn: "create_meter_reading", args: { body: { liters } }, now: NOW, ...AS_OWNER });

const toRace = (name: string, [first, second]: readonly [number, number], setup: readonly string[] = LAST_100) => ({
  name,
  setup: [...CLEAR, ...setup],
  first: toReadingCall(first),
  second: toReadingCall(second),
});

export const meterReadingCases: TCasesByFunction = {
  list_meter_readings: {
    ...rpcContract.list_meter_readings,
    cases: LIST_CASES,
    races: [],
  },
  create_meter_reading: {
    ...rpcContract.create_meter_reading,
    cases: CREATE_CASES,
    races: [
      toRace("a higher reading and then one below it", [300, 200]),
      toRace("two equal readings", [200, 200]),
      toRace("a refused reading and then a good one", [50, 200]),
      toRace("two first readings, the second lower", [300, 200], []),
    ],
  },
};
