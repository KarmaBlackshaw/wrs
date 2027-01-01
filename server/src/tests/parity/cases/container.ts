import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
import { OWNER_ID } from "../constants/employees.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { DELETE_SLIM_TYPE } from "./support/deleteSlimType.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toHolderStatements } from "./support/toHolderStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";

type TPlace = "station" | "external" | { rider: string } | { customer: number };

type TMovementSetup = {
  n: number;
  type: string;
  from: TPlace;
  to: TPlace;
  qty?: number;
  isFull?: boolean;
  containerType?: string;
  at?: string;
  reason?: string;
};

type TCountSetup = {
  n: number;
  date: string;
  containerType?: string;
  full?: number;
  empty?: number;
  expectedFull?: number;
  expectedEmpty?: number;
  at?: string;
  by?: string;
};

type TCustomerSetup = { n: number; firstName?: string; lastName?: string; status?: "pending" | "active" };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_DAY = "2026-06-14T15:59:59.999Z";
const DAY_START = "2026-06-14T16:00:00.000Z";
const DAY_END = "2026-06-15T15:59:59.999Z";
const NEXT_DAY = "2026-06-15T16:00:00.000Z";
const BEFORE_MIDNIGHT = "2026-06-30T15:59:59.999Z";
const AT_MIDNIGHT = "2026-06-30T16:00:00.000Z";
const AFTER_NOW = "2026-07-01T00:00:00.000Z";
const LARGEST_WHOLE = 9_007_199_254_740_991;

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };
const HOLDER_AS_CASHIER = { actorId: WASHER_ID, workspace: "cashier" };
const HOLDER_AS_OWNER = { actorId: WASHER_ID, workspace: "owner" };

const toMovementId = (n: number) => `00000000-0000-4000-a810-${String(n).padStart(12, "0")}`;
const toCountId = (n: number) => `00000000-0000-4000-a820-${String(n).padStart(12, "0")}`;
const toCustomerId = (n: number) => `00000000-0000-4000-a830-${String(n).padStart(12, "0")}`;

const CLEAR = ["delete from public.container_movements", "delete from public.container_counts"];

const ADD_JUG_TYPE = "insert into public.container_types (code, deliverable, deposit_amount) values ('jug', false, 100)";
const DELETE_TYPES = "delete from public.container_types";

const toSqlText = (value?: string) => (value == null ? "null" : `'${value}'`);

const toKind = (place: TPlace) => {
  if (typeof place === "string") {
    return place;
  }

  return "rider" in place ? "rider" : "customer";
};

const findRider = (place: TPlace) => (typeof place === "object" && "rider" in place ? place.rider : undefined);
const findCustomer = (place: TPlace) => (typeof place === "object" && "customer" in place ? toCustomerId(place.customer) : undefined);

const toMovementStatement = ({ n, type, from, to, qty = 1, isFull = true, containerType = "round", at = SETUP_TIME, reason }: TMovementSetup) =>
  `insert into public.container_movements
    (id, created_at, updated_at, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, reason, created_by)
    values ('${toMovementId(n)}', '${at}', '${SETUP_TIME}', '${type}', '${containerType}', ${qty}, ${isFull}, '${toKind(from)}', '${toKind(to)}',
      ${toSqlText(findRider(from) ?? findRider(to))}, ${toSqlText(findCustomer(from) ?? findCustomer(to))}, ${toSqlText(reason)}, '${OWNER_ID}')`;

const toCountStatement = ({
  n,
  date,
  containerType = "round",
  full = 0,
  empty = 0,
  expectedFull = 0,
  expectedEmpty = 0,
  at = SETUP_TIME,
  by = CASHIER_ID,
}: TCountSetup) =>
  `insert into public.container_counts
    (id, created_at, updated_at, date, container_type, "full", empty, expected_full, expected_empty, created_by)
    values ('${toCountId(n)}', '${at}', '${SETUP_TIME}', '${date}', '${containerType}', ${full}, ${empty}, ${expectedFull}, ${expectedEmpty}, '${by}')`;

const toCustomerStatement = ({ n, firstName = "Ana", lastName = "Cruz", status = "active" }: TCustomerSetup) =>
  `insert into public.customers (id, created_at, updated_at, first_name, last_name, phone, address, status)
    values ('${toCustomerId(n)}', '${SETUP_TIME}', '${SETUP_TIME}', '${firstName}', '${lastName}', '09100000${n}', 'Purok 1', '${status}')`;

const toNameStatement = (table: "employees" | "customers", id: string, [firstName, lastName]: readonly [string, string]) =>
  `update public.${table} set first_name = '${firstName}', last_name = '${lastName}' where id = '${id}'`;

const toInactiveStatement = (id: string) => `update public.employees set active = false where id = '${id}'`;

const STOCK = [
  toMovementStatement({ n: 1, type: "purchased", from: "external", to: "station", qty: 5 }),
  toMovementStatement({ n: 2, type: "purchased", from: "external", to: "station", qty: 3, isFull: false }),
  toMovementStatement({ n: 3, type: "purchased", from: "external", to: "station", qty: 9, containerType: "slim" }),
  toMovementStatement({ n: 4, type: "purchased", from: "external", to: "station", qty: 2, isFull: false, containerType: "slim" }),
];

const toOwnerCase = (name: string, args: TJsonObject, setup: readonly string[] = []) => ({ name, args, setup: [...CLEAR, ...setup], now: NOW, ...AS_OWNER });

const toPagedCases = (setup: readonly string[]) =>
  toPageQueryCases({ numberSearch: 1 }).map((written) => ({ ...written, setup: [...CLEAR, ...setup], now: NOW }));

const toMovementCase = (name: string, body: TJson, setup: readonly string[] = STOCK) => toOwnerCase(name, { body }, setup);

const WRITE_OFF: TJsonObject = { type: "lost", containerType: "round", qty: 1, full: true, reason: "Lost" };

const toWriteOffCase = (name: string, changes: TJsonObject, setup: readonly string[] = STOCK) => toMovementCase(name, { ...WRITE_OFF, ...changes }, setup);

const TO_RIDER = toMovementStatement({ n: 5, type: "to_rider", from: "station", to: { rider: RIDER_ID }, qty: 2 });
const TO_CUSTOMER = toMovementStatement({ n: 6, type: "to_customer", from: "station", to: { customer: 1 }, qty: 1 });
const FILLED = toMovementStatement({ n: 7, type: "filled", from: "station", to: "station", qty: 2 });

const AWAY = [...STOCK, toCustomerStatement({ n: 1 }), TO_RIDER, TO_CUSTOMER];
const REFILLED = [...STOCK, FILLED];

const CAME_BACK = [
  ...STOCK,
  toMovementStatement({ n: 5, type: "to_rider", from: "station", to: { rider: RIDER_ID }, qty: 4 }),
  toMovementStatement({ n: 8, type: "returned", from: { rider: RIDER_ID }, to: "station", qty: 1 }),
  toMovementStatement({ n: 9, type: "returned", from: { rider: RIDER_ID }, to: "station", qty: 2, isFull: false }),
];

const MANUAL_TYPE_CASES = ["damaged", "lost", "retired", "purchased"].flatMap((type) => [
  toWriteOffCase(`${type} with a full container`, { type }),
  toWriteOffCase(`${type} with an empty container`, { type, full: false }),
]);

const BALANCE_CASES = [
  toWriteOffCase("all full round containers can be written off", { type: "damaged", qty: 5 }),
  toWriteOffCase("one more than the full round containers is refused", { qty: 6 }),
  toWriteOffCase("all empty round containers can be written off", { qty: 3, full: false }),
  toWriteOffCase("full containers do not cover empty ones", { qty: 4, full: false }),
  toWriteOffCase("all full slim containers can be written off", { type: "retired", containerType: "slim", qty: 9 }),
  toWriteOffCase("round containers do not cover slim ones", { containerType: "slim", qty: 10 }),
  toWriteOffCase("a write-off without any stock", {}, []),
  toWriteOffCase("a write-off below zero names the negative stock", {}, [TO_RIDER]),
  toWriteOffCase("containers of a rider and a customer do not count as station stock", { qty: 3 }, AWAY),
  toWriteOffCase("a filled movement moves stock from empty to full, exactly", { qty: 7 }, REFILLED),
  toWriteOffCase("a filled movement moves stock from empty to full, one too many", { qty: 8 }, REFILLED),
  toWriteOffCase("a filled movement takes from the empties, exactly", { qty: 1, full: false }, REFILLED),
  toWriteOffCase("a filled movement takes from the empties, one too many", { qty: 2, full: false }, REFILLED),
  toWriteOffCase("full containers that came back count again", { qty: 2 }, CAME_BACK),
  toWriteOffCase("one more full container than came back", { qty: 3 }, CAME_BACK),
  toWriteOffCase("empty containers that came back count again", { qty: 5, full: false }, CAME_BACK),
  toWriteOffCase("one more empty container than came back", { qty: 6, full: false }, CAME_BACK),
  toWriteOffCase("a write-off of the largest whole number", { qty: LARGEST_WHOLE }),
  toWriteOffCase("a purchase without any stock", { type: "purchased" }, []),
  toWriteOffCase("a purchase onto a negative stock", { type: "purchased" }, [TO_RIDER]),
  toWriteOffCase("a purchase of full containers", { type: "purchased", qty: 40 }),
  toWriteOffCase("a purchase of empty containers", { type: "purchased", qty: 40, full: false, containerType: "slim" }),
  toWriteOffCase("a purchase of 2147483647", { type: "purchased", qty: 2_147_483_647 }, []),
  toWriteOffCase("a write-off counts a purchase dated after the call", {}, [
    toMovementStatement({ n: 71, type: "purchased", from: "external", to: "station", at: AFTER_NOW }),
  ]),
];

const FIELD_CASES = [
  toWriteOffCase("a reason of one character", { reason: "x" }),
  toWriteOffCase("a reason of 255 emoji is allowed", { reason: "😀".repeat(255) }),
  toWriteOffCase("a reason of 256 emoji is refused", { reason: "😀".repeat(256) }),
  toWriteOffCase("a reason with tabs, line breaks and no-break spaces around it is trimmed", { reason: "\t\n\u00a0Lost at sea\u00a0\r\n\t" }),
  toWriteOffCase("a reason of 255 characters with spaces around it", { reason: `  ${"a".repeat(255)}  ` }),
  toWriteOffCase("a number as the reason", { reason: 5 }),
  toWriteOffCase("a null reason", { reason: null }),
  toWriteOffCase("a quantity below zero", { qty: -1 }),
  toWriteOffCase("a quantity above the largest whole number", { qty: 9_007_199_254_740_992 }),
  toWriteOffCase("a null quantity", { qty: null }),
  toWriteOffCase("a boolean as the quantity", { qty: true }),
  toWriteOffCase("a null full flag", { full: null }),
  toWriteOffCase("a number as the full flag", { full: 0 }),
  toWriteOffCase("a type in capitals", { type: "LOST" }),
  toWriteOffCase("a filled movement cannot be made by hand", { type: "filled" }),
  toWriteOffCase("a container type with a space", { containerType: " round" }),
  toMovementCase("a text as the body", "lost"),
  toMovementCase("a number as the body", 5),
  toMovementCase("a null body", null),
  toMovementCase("a list with one object as the body", [WRITE_OFF]),
];

const ORDER_CASES = [
  toWriteOffCase("a bad type answers before a bad container type", { type: "x", containerType: "x" }),
  toWriteOffCase("a bad container type answers before a bad quantity", { containerType: "x", qty: 0 }),
  toWriteOffCase("a bad quantity answers before a bad full flag", { qty: 0, full: 0 }),
  toWriteOffCase("a bad full flag answers before a bad reason", { full: 0, reason: "" }),
  toWriteOffCase("a bad type answers before a bad reason", { type: "x", reason: "" }),
  toWriteOffCase("a bad reason answers before a deleted type", { containerType: "slim", reason: "" }, [...STOCK, DELETE_SLIM_TYPE]),
  toWriteOffCase("a deleted type answers before the stock", { containerType: "slim", qty: 100 }, [...STOCK, DELETE_SLIM_TYPE]),
  toWriteOffCase("a purchase of a deleted type", { type: "purchased", containerType: "slim" }, [...STOCK, DELETE_SLIM_TYPE]),
  toWriteOffCase("round is written off while slim is deleted", {}, [...STOCK, DELETE_SLIM_TYPE]),
  toWriteOffCase("a bad reason answers before the stock", { qty: 100, reason: "" }),
];

const TIME_CASES = [
  { ...toWriteOffCase("a movement just before midnight takes the time of the call", {}), now: BEFORE_MIDNIGHT },
  { ...toWriteOffCase("a movement at midnight takes the time of the call", {}), now: AT_MIDNIGHT },
];

const toMovementCall = (changes: TJsonObject): TRaceCall => ({ fn: "create_movement", args: { body: { ...WRITE_OFF, ...changes } }, now: NOW, ...AS_OWNER });

const toCountsCall = (counts: TJson, actor = AS_CASHIER): TRaceCall => ({ fn: "create_counts", args: { body: { counts } }, now: NOW, ...actor });

const toCountLine = (containerType: string, full: number, empty: number) => ({ containerType, full, empty });

const ROUND_LINE = toCountLine("round", 5, 3);
const SLIM_LINE = toCountLine("slim", 9, 2);

const toCountsCase = (name: string, body: TJson, setup: readonly string[] = STOCK) => ({
  name,
  args: { body },
  setup: [...CLEAR, ...setup],
  now: NOW,
  ...AS_CASHIER,
});

const toLinesCase = (name: string, counts: TJson, setup: readonly string[] = STOCK) => toCountsCase(name, { counts }, setup);

const COUNTED_BY_OWNER = toCountStatement({ n: 1, date: "2026-06-15", full: 1, empty: 1, expectedFull: 5, expectedEmpty: 3, by: OWNER_ID });
const COUNTED_SAME = toCountStatement({ n: 1, date: "2026-06-15", full: 5, empty: 3, expectedFull: 5, expectedEmpty: 3 });
const COUNTED_STALE = toCountStatement({ n: 1, date: "2026-06-15", full: 5, empty: 3, expectedFull: 1, expectedEmpty: 1 });
const COUNTED_SLIM = toCountStatement({ n: 2, date: "2026-06-15", containerType: "slim", full: 4, empty: 4, expectedFull: 4, expectedEmpty: 4 });
const COUNTED_DAY_BEFORE = toCountStatement({ n: 3, date: "2026-06-14", full: 2, empty: 2 });
const COUNTED_LAST_DAY = toCountStatement({ n: 4, date: "2026-06-30", full: 2, empty: 2 });

const CREATE_COUNTS_CASES = [
  toLinesCase("more than expected", [toCountLine("round", 6, 4)]),
  toLinesCase("fewer than expected", [toCountLine("round", 4, 1)]),
  toLinesCase("the same as expected", [ROUND_LINE]),
  toLinesCase("more full and fewer empty", [toCountLine("round", 6, 1)]),
  toLinesCase("both types, slim sent first", [SLIM_LINE, ROUND_LINE]),
  toLinesCase("only slim", [SLIM_LINE]),
  toLinesCase("a count of zero", [toCountLine("round", 0, 0)]),
  toLinesCase("no movements at all gives an expected zero", [ROUND_LINE, SLIM_LINE], []),
  toLinesCase("a negative expected stock", [ROUND_LINE], [TO_RIDER]),
  toLinesCase("a count after a filled movement", [ROUND_LINE], REFILLED),
  toLinesCase("a count ignores containers of riders and customers", [ROUND_LINE], AWAY),
  toLinesCase(
    "a count expects a movement dated after the call",
    [ROUND_LINE],
    [...STOCK, toMovementStatement({ n: 72, type: "purchased", from: "external", to: "station", qty: 2, at: AFTER_NOW })]
  ),
  toLinesCase("a repeated count by another employee keeps its id and time", [ROUND_LINE], [...STOCK, COUNTED_BY_OWNER]),
  toLinesCase("a repeated count by the same employee with the same values", [ROUND_LINE], [...STOCK, COUNTED_SAME]),
  toLinesCase("a repeated count after stock changed takes the new expected numbers", [ROUND_LINE], [...STOCK, COUNTED_STALE]),
  toLinesCase("a repeated count of one type leaves the other type alone", [toCountLine("round", 7, 7)], [...STOCK, COUNTED_BY_OWNER, COUNTED_SLIM]),
  toLinesCase("a count of the day before is not replaced", [ROUND_LINE], [...STOCK, COUNTED_DAY_BEFORE]),
  { ...toLinesCase("just before midnight in Manila", [ROUND_LINE], [...STOCK, COUNTED_LAST_DAY]), now: BEFORE_MIDNIGHT },
  { ...toLinesCase("at midnight in Manila", [ROUND_LINE], [...STOCK, COUNTED_LAST_DAY]), now: AT_MIDNIGHT },
  toLinesCase("one bad line after a good one", [ROUND_LINE, toCountLine("slim", -1, 0)]),
  toLinesCase("one bad line before a good one", [toCountLine("slim", -1, 0), ROUND_LINE]),
  toLinesCase("a line that is null", [ROUND_LINE, null]),
  toLinesCase("a line that is a list", [[ROUND_LINE]]),
  toLinesCase("the same type twice with a bad line", [ROUND_LINE, ROUND_LINE, toCountLine("slim", -1, 0)]),
  toLinesCase("the same type twice with the type deleted", [SLIM_LINE, SLIM_LINE], [...STOCK, DELETE_SLIM_TYPE]),
  toLinesCase("slim is deleted, slim alone", [SLIM_LINE], [...STOCK, DELETE_SLIM_TYPE]),
  toLinesCase("slim is deleted, round and slim", [ROUND_LINE, SLIM_LINE], [...STOCK, DELETE_SLIM_TYPE]),
  toLinesCase("both types are deleted, slim sent first", [SLIM_LINE, ROUND_LINE], [...STOCK, DELETE_TYPES]),
  toLinesCase("counts as an object", ROUND_LINE),
  toLinesCase("counts as null", null),
  toCountsCase("a text as the counts body", "counts"),
  toCountsCase("a number as the counts body", 5),
  toCountsCase("a null counts body", null),
];

const LOG_PEOPLE = [
  toCustomerStatement({ n: 1, firstName: "Ángel", lastName: "Peña" }),
  toCustomerStatement({ n: 2, firstName: "Ben", lastName: "Dela Cruz", status: "pending" }),
  toNameStatement("employees", RIDER_ID, ["Óscar", "Núñez"]),
  toInactiveStatement(SECOND_RIDER_ID),
];

const LOG = [
  ...LOG_PEOPLE,
  ADD_JUG_TYPE,
  toMovementStatement({ n: 11, type: "purchased", from: "external", to: "station", qty: 20, at: "2026-06-01T01:00:00.000Z" }),
  toMovementStatement({ n: 12, type: "to_rider", from: "station", to: { rider: RIDER_ID }, qty: 10, at: "2026-06-02T01:00:00.000Z" }),
  toMovementStatement({ n: 13, type: "to_customer", from: { rider: RIDER_ID }, to: { customer: 1 }, qty: 4, at: "2026-06-03T01:00:00.000Z" }),
  toMovementStatement({
    n: 14,
    type: "collected",
    from: { customer: 1 },
    to: { rider: SECOND_RIDER_ID },
    qty: 3,
    isFull: false,
    at: "2026-06-04T01:00:00.000Z",
  }),
  toMovementStatement({
    n: 15,
    type: "returned",
    from: { rider: SECOND_RIDER_ID },
    to: "station",
    qty: 2,
    isFull: false,
    at: "2026-06-05T01:00:00.000Z",
  }),
  toMovementStatement({ n: 16, type: "damaged", from: "station", to: "external", qty: 1, at: "2026-06-06T01:00:00.000Z", reason: "Cracked" }),
  toMovementStatement({ n: 17, type: "lost", from: "station", to: "external", qty: 5, at: "2026-06-07T01:00:00.000Z" }),
  toMovementStatement({ n: 18, type: "retired", from: "station", to: "external", qty: 6, containerType: "slim", at: "2026-06-08T01:00:00.000Z" }),
  toMovementStatement({ n: 19, type: "filled", from: "station", to: "station", qty: 7, at: "2026-06-09T01:00:00.000Z" }),
  toMovementStatement({ n: 20, type: "to_customer", from: "station", to: { customer: 2 }, qty: 8, at: "2026-06-10T01:00:00.000Z" }),
  toMovementStatement({ n: 21, type: "purchased", from: "external", to: "station", qty: 9, containerType: "jug", at: "2026-06-11T01:00:00.000Z" }),
];

const DAY_EDGES = [BEFORE_DAY, DAY_START, DAY_END, NEXT_DAY].map((at, index) =>
  toMovementStatement({ n: 31 + index, type: "purchased", from: "external", to: "station", qty: index + 1, at })
);

const toFilterRow = ({ n, type = "to_customer", from = { rider: RIDER_ID }, to = { customer: 1 }, at = NOW }: Partial<TMovementSetup> & { n: number }) =>
  toMovementStatement({ n, type, from, to, at });

const ONE_PER_FILTER = [
  ...LOG_PEOPLE,
  toFilterRow({ n: 41 }),
  toFilterRow({ n: 42, at: BEFORE_DAY }),
  toFilterRow({ n: 43, at: NEXT_DAY }),
  toFilterRow({ n: 44, type: "collected", from: { customer: 1 }, to: { rider: RIDER_ID } }),
  toFilterRow({ n: 45, from: "station" }),
  toFilterRow({ n: 46, to: { customer: 2 } }),
];

const TIED = [52, 51, 53].map((n) => toMovementStatement({ n, type: "purchased", from: "external", to: "station", qty: n, at: NOW }));

const toMovementsCase = (name: string, query: TJson, setup: readonly string[] = LOG) => toOwnerCase(name, { query }, setup);

const MOVEMENT_TYPES = ["purchased", "to_rider", "to_customer", "collected", "returned", "damaged", "lost", "retired", "filled"];
const LOCATIONS = ["station", "rider", "customer", "external"];
const THE_DAY = "2026-06-15";

const LIST_MOVEMENT_CASES = [
  ...toPagedCases(LOG),
  toMovementsCase("all nine types", {}),
  ...MOVEMENT_TYPES.map((type) => toMovementsCase(`movements of type ${type}`, { type })),
  ...LOCATIONS.map((location) => toMovementsCase(`movements from or to ${location}`, { location })),
  toMovementsCase("a customer", { customerId: toCustomerId(1) }),
  toMovementsCase("an unknown customer", { customerId: toCustomerId(999) }),
  toMovementsCase("a customer id in capitals", { customerId: toCustomerId(1).toUpperCase() }),
  toMovementsCase("from one day", { from: THE_DAY }, DAY_EDGES),
  toMovementsCase("up to one day", { to: THE_DAY }, DAY_EDGES),
  toMovementsCase("one day alone", { from: THE_DAY, to: THE_DAY }, DAY_EDGES),
  toMovementsCase("from after to", { from: "2026-06-16", to: THE_DAY }, DAY_EDGES),
  toMovementsCase("every filter together", { from: THE_DAY, to: THE_DAY, type: "to_customer", location: "rider", customerId: toCustomerId(1) }, ONE_PER_FILTER),
  toMovementsCase("rows with the same time come back by id, highest first", {}, TIED),
  toMovementsCase("page 2 of 3 with a total", { page: 2, pageSize: 4 }),
  toMovementsCase("the last page is not full", { page: 3, pageSize: 4 }),
  toMovementsCase("a tie across two pages, the first", { page: 1, pageSize: 2 }, TIED),
  toMovementsCase("a tie across two pages, the second", { page: 2, pageSize: 2 }, TIED),
  toMovementsCase("null and empty filters are ignored", { from: "", to: null, type: "", location: null, customerId: "" }),
  toMovementsCase("a movement of another container type", { type: "purchased" }),
  toMovementsCase("a bad first day answers before a bad type", { from: "x", type: "x" }),
  toMovementsCase("a bad last day answers before a bad type", { to: "2026-02-30", type: "x" }),
  toMovementsCase("a bad type answers before a bad location", { type: "x", location: "x" }),
  toMovementsCase("a bad location answers before a bad customer", { location: "x", customerId: "x" }),
  toMovementsCase("a manual movement with a reason beside one without", {}, [
    toMovementStatement({ n: 61, type: "lost", from: "station", to: "external", reason: "Gone", at: NOW }),
    toMovementStatement({ n: 62, type: "lost", from: "station", to: "external", at: DAY_START }),
  ]),
];

const toCountsListCase = (name: string, query: TJson, setup: readonly string[]) => toOwnerCase(name, { query }, setup);

const THREE_DAYS = ["2026-06-14", "2026-06-15", "2026-06-16"].map((date, index) => toCountStatement({ n: 10 + index, date, full: index + 1 }));

const TWO_BY_TWO = [
  toCountStatement({ n: 21, date: "2026-06-14", containerType: "slim" }),
  toCountStatement({ n: 22, date: "2026-06-14" }),
  toCountStatement({ n: 23, date: "2026-06-15", containerType: "slim" }),
  toCountStatement({ n: 24, date: "2026-06-15" }),
];

const VARIANCES = [
  toCountStatement({ n: 31, date: "2026-06-15", full: 9, empty: 1, expectedFull: 4, expectedEmpty: 6 }),
  toCountStatement({ n: 32, date: "2026-06-14", full: 3, empty: 3, expectedFull: 3, expectedEmpty: 3 }),
  toCountStatement({ n: 33, date: "2026-06-13", full: 2, empty: 0, expectedFull: -5, expectedEmpty: -1 }),
];

const FIVE_COUNTS = [...THREE_DAYS, toCountStatement({ n: 25, date: "2026-06-13" }), toCountStatement({ n: 26, date: "2026-06-14", containerType: "slim" })];

const LIST_COUNT_CASES = [
  ...toPagedCases(TWO_BY_TWO),
  toCountsListCase("counts from one day", { from: THE_DAY }, THREE_DAYS),
  toCountsListCase("counts up to one day", { to: THE_DAY }, THREE_DAYS),
  toCountsListCase("counts of one day alone", { from: THE_DAY, to: THE_DAY }, THREE_DAYS),
  toCountsListCase("from after to", { from: "2026-06-16", to: THE_DAY }, THREE_DAYS),
  toCountsListCase("null and empty dates are ignored", { from: "", to: null }, THREE_DAYS),
  toCountsListCase("newest date first, then by type", {}, TWO_BY_TWO),
  toCountsListCase("variances above, below and at zero", {}, VARIANCES),
  toCountsListCase("page 2 of 3 with a total", { page: 2, pageSize: 2 }, FIVE_COUNTS),
  toCountsListCase("a date across two pages, the first", { page: 1, pageSize: 3 }, TWO_BY_TWO),
  toCountsListCase("a date across two pages, the second", { page: 2, pageSize: 3 }, TWO_BY_TWO),
  toCountsListCase("a count by an inactive employee", {}, [
    toCountStatement({ n: 41, date: THE_DAY, by: SECOND_RIDER_ID }),
    toInactiveStatement(SECOND_RIDER_ID),
  ]),
  toCountsListCase("a count of another container type", {}, [
    ADD_JUG_TYPE,
    toCountStatement({ n: 42, date: THE_DAY, containerType: "jug" }),
    toCountStatement({ n: 43, date: THE_DAY }),
  ]),
  toCountsListCase("the time of the count does not decide its order", {}, [
    toCountStatement({ n: 44, date: "2026-06-14", at: NOW }),
    toCountStatement({ n: 45, date: THE_DAY, at: SETUP_TIME }),
  ]),
  toCountsListCase("a long q answers before a bad first day", { q: "a".repeat(101), from: "x" }, THREE_DAYS),
  toCountsListCase("a bad first day answers before a bad last day", { from: "x", to: "x" }, THREE_DAYS),
];

const R1 = { rider: RIDER_ID };
const R2 = { rider: SECOND_RIDER_ID };
const C1 = { customer: 1 };
const C2 = { customer: 2 };

const HOLDERS = [toCustomerStatement({ n: 1 }), toCustomerStatement({ n: 2, firstName: "Ben", lastName: "Reyes" })];

const toRows = (rows: readonly Omit<TMovementSetup, "n">[]) => rows.map((row, index) => toMovementStatement({ ...row, n: 101 + index }));

const EVERY_TYPE = [
  ...HOLDERS,
  ...toRows([
    { type: "purchased", from: "external", to: "station", qty: 1 },
    { type: "to_rider", from: "station", to: R1, qty: 2 },
    { type: "to_customer", from: R1, to: C1, qty: 4 },
    { type: "collected", from: C1, to: R1, qty: 8 },
    { type: "returned", from: R1, to: "station", qty: 16 },
    { type: "damaged", from: "station", to: "external", qty: 32 },
    { type: "lost", from: R1, to: "external", qty: 64 },
    { type: "retired", from: C1, to: "external", qty: 128 },
    { type: "filled", from: "station", to: "station", qty: 256 },
  ]),
];

const OTHER_WAY_ROUND = [
  ...HOLDERS,
  ...toRows([
    { type: "purchased", from: "station", to: "external", qty: 1 },
    { type: "to_rider", from: R1, to: "station", qty: 2 },
    { type: "to_customer", from: C1, to: R1, qty: 4 },
    { type: "collected", from: R1, to: C1, qty: 8 },
    { type: "returned", from: "station", to: R1, qty: 16 },
    { type: "damaged", from: "external", to: "station", qty: 32 },
    { type: "lost", from: "external", to: R1, qty: 64 },
    { type: "retired", from: "external", to: C1, qty: 128 },
  ]),
];

const MIXED = [
  ...HOLDERS,
  ...STOCK,
  ...toRows([
    { type: "to_rider", from: "station", to: R1, qty: 2 },
    { type: "to_rider", from: "station", to: R2, qty: 1, containerType: "slim" },
    { type: "to_customer", from: "station", to: C1, qty: 1 },
    { type: "to_customer", from: "station", to: C2, qty: 1, containerType: "slim", isFull: false },
    { type: "damaged", from: "station", to: "external", qty: 1 },
  ]),
];

const AT_EDGES = [
  ...HOLDERS,
  ...toRows([
    { type: "purchased", from: "external", to: "station", qty: 1, at: DAY_END },
    { type: "purchased", from: "external", to: "station", qty: 2, at: NEXT_DAY },
    { type: "to_rider", from: "station", to: R1, qty: 4, at: DAY_END },
    { type: "to_rider", from: "station", to: R1, qty: 8, at: NEXT_DAY },
  ]),
];

const CAME_HOME = [
  ...toRows([
    { type: "purchased", from: "external", to: "station", qty: 5, at: "2026-06-01T01:00:00.000Z" },
    { type: "to_rider", from: "station", to: R1, qty: 3, at: "2026-06-02T01:00:00.000Z" },
    { type: "returned", from: R1, to: "station", qty: 3, at: "2026-06-20T01:00:00.000Z" },
  ]),
];

const ACCENTED = [
  toCustomerStatement({ n: 1, firstName: "Zoe" }),
  toCustomerStatement({ n: 2, firstName: "angel", lastName: "cruz" }),
  toCustomerStatement({ n: 3, firstName: "Ángel" }),
  toCustomerStatement({ n: 4, firstName: "Andres" }),
  ...toRows([1, 2, 3, 4].map((customer) => ({ type: "to_customer", from: "station", to: { customer } }))),
];

const SAME_NAME = [
  toCustomerStatement({ n: 1 }),
  toCustomerStatement({ n: 2 }),
  ...toRows(
    [2, 1].flatMap((customer) =>
      ["slim", "round"].map((containerType) => ({ type: "to_customer", from: "station", to: { customer }, containerType, qty: customer }))
    )
  ),
];

const NAME_BEFORE_TYPE = [
  toCustomerStatement({ n: 1, firstName: "Abel" }),
  toCustomerStatement({ n: 2, firstName: "Bert" }),
  ...toRows([
    { type: "to_customer", from: "station", to: C1, containerType: "slim" },
    { type: "to_customer", from: "station", to: C2, containerType: "round" },
  ]),
];

const SHUFFLED_NAMESAKES = [4, 2, 5, 1, 3];

const NAMESAKES = [
  ...SHUFFLED_NAMESAKES.map((n) => toCustomerStatement({ n })),
  ...toRows(SHUFFLED_NAMESAKES.map((customer) => ({ type: "to_customer", from: "station", to: { customer }, qty: customer }))),
];

const toHoldingsCase = (name: string, query: TJson, setup: readonly string[] = MIXED) => toOwnerCase(name, { query }, setup);

const HOLDING_SUM_CASES = [
  toHoldingsCase("every movement type on both sides", {}, EVERY_TYPE),
  toHoldingsCase("every movement type on the outside", { locationKind: "external" }, EVERY_TYPE),
  toHoldingsCase("the same movements the other way round", {}, OTHER_WAY_ROUND),
  toHoldingsCase("the same movements the other way round, outside", { locationKind: "external" }, OTHER_WAY_ROUND),
  toHoldingsCase("a filled movement turns empty into full", {}, REFILLED),
  toHoldingsCase("a filled movement of empties changes nothing", {}, [
    ...STOCK,
    toMovementStatement({ n: 7, type: "filled", from: "station", to: "station", qty: 2, isFull: false }),
  ]),
  toHoldingsCase("a delivery from rider to customer and a collection back leave the station alone", {}, [
    ...HOLDERS,
    ...STOCK,
    ...toRows([
      { type: "to_customer", from: R1, to: C1, qty: 3 },
      { type: "collected", from: C1, to: R2, qty: 1, isFull: false },
    ]),
  ]),
  toHoldingsCase("a holder with zero of both is left out", {}, [
    ...toRows([
      { type: "to_rider", from: "station", to: R1, qty: 2 },
      { type: "returned", from: R1, to: "station", qty: 2 },
    ]),
  ]),
  toHoldingsCase("a holder with zero full and some empty stays", {}, [
    ...toRows([
      { type: "to_rider", from: "station", to: R1, qty: 2 },
      { type: "returned", from: R1, to: "station", qty: 2 },
      { type: "collected", from: "station", to: R1, qty: 1, isFull: false },
    ]),
  ]),
  toHoldingsCase("plus one full and minus one empty stays", {}, [
    ...toRows([
      { type: "to_rider", from: "station", to: R1, qty: 1 },
      { type: "returned", from: R1, to: "station", qty: 1, isFull: false },
    ]),
  ]),
  toHoldingsCase("a rider and a customer below zero", {}, [
    ...HOLDERS,
    ...toRows([
      { type: "returned", from: R1, to: "station", qty: 2 },
      { type: "collected", from: C1, to: "station", qty: 3, isFull: false },
    ]),
  ]),
  toHoldingsCase("a movement after now still counts without a date", {}, [
    ...toRows([{ type: "purchased", from: "external", to: "station", qty: 2, at: AFTER_NOW }]),
  ]),
];

const HOLDING_FILTER_CASES = [
  ...LOCATIONS.map((locationKind) => toHoldingsCase(`holdings of ${locationKind}`, { locationKind })),
  ...["round", "slim"].map((containerType) => toHoldingsCase(`holdings of ${containerType} containers`, { containerType })),
  toHoldingsCase("one place and one type", { locationKind: "rider", containerType: "slim" }),
  toHoldingsCase("no filter leaves the outside out", {}),
  toHoldingsCase("null and empty filters are ignored", { locationKind: "", containerType: null, at: "" }),
  toHoldingsCase("another container type is listed", {}, [
    ADD_JUG_TYPE,
    ...toRows([{ type: "purchased", from: "external", to: "station", containerType: "jug" }]),
  ]),
  toHoldingsCase("another container type is left out by a type filter", { containerType: "round" }, [
    ADD_JUG_TYPE,
    ...STOCK,
    ...toRows([{ type: "purchased", from: "external", to: "station", containerType: "jug" }]),
  ]),
  toHoldingsCase("at the end of a day", { at: THE_DAY }, AT_EDGES),
  toHoldingsCase("at the end of a day, outside", { at: THE_DAY, locationKind: "external" }, AT_EDGES),
  toHoldingsCase("at before the first movement", { at: "2025-12-31" }),
  toHoldingsCase("at in the future", { at: "2030-01-01" }),
  toHoldingsCase("at a day when a holder that is empty now held containers", { at: THE_DAY }, CAME_HOME),
  toHoldingsCase("a bad place answers before a bad type", { locationKind: "x", containerType: "x" }),
  toHoldingsCase("a bad type answers before a bad date", { containerType: "x", at: "x" }),
  toHoldingsCase("a bad page answers before a bad date", { page: 0, at: "x" }),
];

const HOLDING_ORDER_CASES = [
  toHoldingsCase("places come back by their text", {}, MIXED),
  toHoldingsCase("labels with accents and capitals", { locationKind: "customer" }, ACCENTED),
  toHoldingsCase("two customers with one name", { locationKind: "customer" }, SAME_NAME),
  toHoldingsCase("page 2 of 3 with a total", { page: 2, pageSize: 3 }),
  toHoldingsCase("the name sorts before the container type", { locationKind: "customer" }, NAME_BEFORE_TYPE),
  toHoldingsCase("five customers with one name come back by id", { locationKind: "customer" }, NAMESAKES),
  toHoldingsCase("a tie across two pages, the first", { locationKind: "customer", page: 1, pageSize: 3 }, NAMESAKES),
  toHoldingsCase("a tie across two pages, the second", { locationKind: "customer", page: 2, pageSize: 3 }, NAMESAKES),
  toHoldingsCase("an inactive rider and a pending customer keep their names", {}, [
    ...MIXED,
    toInactiveStatement(SECOND_RIDER_ID),
    `update public.customers set status = 'pending' where id = '${toCustomerId(2)}'`,
  ]),
];

const STOCK_ONLY = ["inventory.stock"];

const toQueryArgs = (query?: TJsonObject): TJsonObject => (query ? { query } : {});

const toHolderCase = (
  name: string,
  { codes, query, actor = HOLDER_AS_CASHIER }: { codes: readonly string[]; query?: TJsonObject; actor?: typeof HOLDER_AS_CASHIER }
) => ({
  name,
  args: toQueryArgs(query),
  setup: [...CLEAR, ...MIXED, ...toHolderStatements(codes)],
  now: NOW,
  ...actor,
});

const HOLDING_ACCESS_CASES = [
  toHolderCase("inventory.stock reads the station", { codes: STOCK_ONLY, query: { locationKind: "station" } }),
  toHolderCase("inventory.stock reads the station at a day with a type", {
    codes: STOCK_ONLY,
    query: { locationKind: "station", at: THE_DAY, containerType: "round" },
  }),
  toHolderCase("inventory.stock may not ask for everything", { codes: STOCK_ONLY }),
  toHolderCase("inventory.stock may not send an empty place", { codes: STOCK_ONLY, query: { locationKind: "" } }),
  ...["rider", "customer", "external"].map((locationKind) =>
    toHolderCase(`inventory.stock may not ask for ${locationKind}`, { codes: STOCK_ONLY, query: { locationKind } })
  ),
  toHolderCase("a bad place answers before the role", { codes: STOCK_ONLY, query: { locationKind: "bogus" } }),
  toHolderCase("a bad page answers before the role", { codes: STOCK_ONLY, query: { page: 0 } }),
  toHolderCase("a bad date answers before the role", { codes: STOCK_ONLY, query: { at: "x" } }),
  toHolderCase("trips.dispatch reads the station", { codes: ["trips.dispatch"], query: { locationKind: "station" } }),
  toHolderCase("trips.dispatch may not ask for everything", { codes: ["trips.dispatch"] }),
  toHolderCase("inventory.view reads everything", { codes: ["inventory.view"], actor: HOLDER_AS_OWNER }),
  toHolderCase("inventory.view reads the outside", { codes: ["inventory.view"], query: { locationKind: "external" }, actor: HOLDER_AS_OWNER }),
  toHolderCase("inventory.view counts in the cashier workspace too", { codes: ["inventory.view", "inventory.stock"] }),
  toHolderCase("trips.view is not enough", { codes: ["trips.view"], query: { locationKind: "station" }, actor: HOLDER_AS_OWNER }),
];

const WITH_STOCK = [...CLEAR, ...STOCK];

const toRace = (name: string, first: TRaceCall, second: TRaceCall) => ({ name, setup: WITH_STOCK, first, second });

const LOSE_ONE = toMovementCall({});
const LOSE_ALL_FULL = toMovementCall({ qty: 5 });
const PURCHASE_ONE = toMovementCall({ type: "purchased" });
const COUNT_ROUND = toCountsCall([ROUND_LINE]);
const COUNT_SLIM = toCountsCall([SLIM_LINE]);

const CREATE_MOVEMENT_RACES = [
  toRace("two write-offs of the last containers", LOSE_ALL_FULL, toMovementCall({ type: "retired", qty: 5 })),
  toRace("two write-offs that both fit", toMovementCall({ qty: 2 }), toMovementCall({ type: "damaged", qty: 3 })),
  toRace("a write-off while empties are written off", toMovementCall({ qty: 3, full: false }), LOSE_ALL_FULL),
  toRace("a purchase before a write-off that needs it", PURCHASE_ONE, toMovementCall({ qty: 6 })),
  toRace("another container type does not wait", LOSE_ONE, toMovementCall({ containerType: "slim" })),
  toRace("a write-off before a count", toMovementCall({ qty: 2 }), COUNT_ROUND),
  toRace("a write-off before a count of the other type", LOSE_ONE, COUNT_SLIM),
  toRace(
    "a write-off while the deposit changes",
    { fn: "update_container_type", args: { code: "round", body: { depositAmount: 111 } }, ...AS_OWNER },
    LOSE_ONE
  ),
  toRace("a list does not wait for a write-off", LOSE_ONE, { fn: "list_holdings", args: {}, now: NOW, ...AS_OWNER }),
];

const CREATE_COUNTS_RACES = [
  toRace("a count before a write-off", COUNT_ROUND, LOSE_ALL_FULL),
  toRace("a count before a purchase", COUNT_ROUND, PURCHASE_ONE),
  toRace("two counts of one type", COUNT_ROUND, toCountsCall([toCountLine("round", 1, 1)], { actorId: MULTI_ID, workspace: "cashier" })),
  toRace("counts that share one type", toCountsCall([ROUND_LINE, SLIM_LINE]), toCountsCall([toCountLine("slim", 1, 1), toCountLine("round", 2, 2)])),
  toRace("counts of different types do not wait", COUNT_ROUND, COUNT_SLIM),
];

export const containerCases: TCasesByFunction = {
  list_holdings: {
    ...rpcContract.list_holdings,
    races: [],
    cases: [...toPagedCases(MIXED), ...HOLDING_SUM_CASES, ...HOLDING_FILTER_CASES, ...HOLDING_ORDER_CASES, ...HOLDING_ACCESS_CASES],
  },
  list_movements: { ...rpcContract.list_movements, races: [], cases: LIST_MOVEMENT_CASES },
  create_movement: {
    ...rpcContract.create_movement,
    races: CREATE_MOVEMENT_RACES,
    cases: [...BALANCE_CASES, ...MANUAL_TYPE_CASES, ...FIELD_CASES, ...ORDER_CASES, ...TIME_CASES],
  },
  list_counts: { ...rpcContract.list_counts, races: [], cases: LIST_COUNT_CASES },
  create_counts: { ...rpcContract.create_counts, races: CREATE_COUNTS_RACES, cases: CREATE_COUNTS_CASES },
};
