import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { OWNER_ROLE_ID, RIDER_ROLE_ID } from "./support/roleIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toOwnershipStatement } from "./support/toOwnershipStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };

type TAssignment = { customerId: string; riderId: string };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_MANILA_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MANILA_MIDNIGHT = "2026-06-15T16:00:00.000Z";
const ONE_TIME = "2026-06-01T02:03:04.567Z";

const LETTERED_RIDER_ID = "00000000-0000-4000-a750-0000000000ab";
const SECOND_LETTERED_RIDER_ID = "00000000-0000-4000-a750-0000000000cd";
const LETTERED_OWNER_ID = "00000000-0000-4000-a750-0000000000ef";

const UNKNOWN_CUSTOMER_ID = toCustomerId(999);
const LOWER_UNKNOWN_CUSTOMER_ID = toCustomerId(998);
const UNKNOWN_LETTERED_ID = "00000000-0000-4000-a750-0000000000fa";

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup,
  now,
  ...actor,
});

const toInactive = (actorId: string) => toActiveStatement({ actorId, isActive: false });
const toGrant = (employeeId: string, code: string) => toOverrideStatements({ employeeId, effect: "grant", codes: [code] });
const toRemoval = (employeeId: string, code: string) => toOverrideStatements({ employeeId, effect: "remove", codes: [code] });

const toLetteredEmployee = ({ id, name, roleId }: { id: string; name: string; roleId: string }) =>
  `insert into public.employees (id, created_at, updated_at, username, active, hire_date, first_name, last_name, role_id)
    values ('${id}', '${SETUP_TIME}', '${SETUP_TIME}', '${name.toLowerCase()}', true, '2026-01-01', '${name}', 'Letters', '${roleId}')`;

const LETTERED_RIDER = toLetteredEmployee({ id: LETTERED_RIDER_ID, name: "Lito", roleId: RIDER_ROLE_ID });
const SECOND_LETTERED_RIDER = toLetteredEmployee({ id: SECOND_LETTERED_RIDER_ID, name: "Dodong", roleId: RIDER_ROLE_ID });
const LETTERED_OWNER = [toLetteredEmployee({ id: LETTERED_OWNER_ID, name: "Olga", roleId: OWNER_ROLE_ID }), ...toGrant(LETTERED_OWNER_ID, "trips.drive")];
const AS_LETTERED_OWNER = { actorId: LETTERED_OWNER_ID, workspace: "owner" };

const ASSIGNED = toCustomerStatement({ n: 1, firstName: "Uma", lastName: "Parity", riderId: RIDER_ID, interval: 7 });
const OPEN = toCustomerStatement({ n: 2, firstName: "Vera", lastName: "Open" });
const NEIGHBOUR = toCustomerStatement({ n: 3, firstName: "Wena", lastName: "Neighbour", riderId: RIDER_ID });
const PENDING = toCustomerStatement({ n: 5, firstName: "Pia", lastName: "Pending", riderId: RIDER_ID, status: "pending" });
const OTHER_OPEN = toCustomerStatement({ n: 4, firstName: "Xena", lastName: "Open" });
const CUSTOMERS = [ASSIGNED, OPEN, NEIGHBOUR];

const toListCase = (name: string, { id = toCustomerId(1), query, setup = [], ...options }: TCaseOptions & { id?: string | null; query?: TJson } = {}) =>
  toCase(name, query === undefined ? { id } : { id, query }, { ...options, setup: [ASSIGNED, ...setup] });

const EVENTS = ["created", "claimed_by_delivery", "released", "released_early", "reassigned", "assigned"] as const;

const MANY_EVENTS = Array.from({ length: 27 }, (_, index) =>
  toOwnershipStatement({
    n: index + 1,
    event: EVENTS[index % EVENTS.length],
    createdAt: `2026-06-01T02:${String(index).padStart(2, "0")}:00.000Z`,
  })
);

const THREE_AT_ONE_TIME = [1, 2, 3].map((n) => toOwnershipStatement({ n, createdAt: ONE_TIME }));

const BAD_QUERIES: readonly (readonly [string, TJson])[] = [
  ["a null query", null],
  ["a text as the query", "page"],
  ["a list as the query", ["page"]],
  ["page as empty text", { page: "" }],
  ["page as null", { page: null }],
  ["page and size as text", { page: "2", pageSize: "2" }],
  ["page 0", { page: 0 }],
  ["page 1.5", { page: 1.5 }],
  ["page size 100", { pageSize: 100 }],
  ["page size 101", { pageSize: 101 }],
];

const LIST_CASES = [
  toListCase("27 events give the first 25", { setup: MANY_EVENTS }),
  toListCase("page 2 of three events with one time", { query: { page: 2, pageSize: 2 }, setup: THREE_AT_ONE_TIME }),
  toListCase("three events with one time on one page", { query: { page: 1 }, setup: THREE_AT_ONE_TIME }),
  toListCase("events of another customer are left out", {
    setup: [OPEN, toOwnershipStatement({ n: 1 }), toOwnershipStatement({ n: 2, customer: 2 }), toOwnershipStatement({ n: 3, customer: 2 })],
  }),
  toListCase("an event without a rider has no rider name", {
    setup: [
      toOwnershipStatement({ n: 1, createdAt: "2026-06-01T00:00:00.000Z" }),
      toOwnershipStatement({ n: 2, event: "released", riderId: null, createdAt: "2026-06-02T00:00:00.000Z" }),
    ],
  }),
  toListCase("two events by two employees", {
    setup: [
      toOwnershipStatement({ n: 1, riderId: SECOND_RIDER_ID, createdAt: "2026-06-01T00:00:00.000Z" }),
      toOwnershipStatement({ n: 2, riderId: SECOND_RIDER_ID, by: CASHIER_ID, createdAt: "2026-06-02T00:00:00.000Z" }),
    ],
  }),
  toListCase("a page past the end keeps the total", { query: { page: 9, pageSize: 2 }, setup: THREE_AT_ONE_TIME }),
  toListCase("a customer without events"),
  ...BAD_QUERIES.map(([name, query]) => toListCase(name, { query, setup: THREE_AT_ONE_TIME })),
  toListCase("a customer id in capitals", { id: toCustomerId(1).toUpperCase(), setup: THREE_AT_ONE_TIME }),
  toListCase("an unknown customer", { id: UNKNOWN_CUSTOMER_ID }),
  toListCase("a null customer id", { id: null }),
  toListCase("a customer id that is not a uuid", { id: "customer" }),
  toListCase("an unknown customer and page 0", { id: UNKNOWN_CUSTOMER_ID, query: { page: 0 } }),
  toListCase("an id that is not a uuid and page 0", { id: "customer", query: { page: 0 } }),
  ...toMemberAccessCases({
    permission: "sales.customers_view",
    call: (name, options) => toListCase(name, { ...options, setup: [...(options.setup ?? []), ...THREE_AT_ONE_TIME] }),
  }),
];

const toDelivered = (at: string, customer = 1) => toDeliveryStatement({ n: customer, customer, at, type: "cash" });

const DUE_TOMORROW = toDelivered("2026-06-09T04:00:00Z");

const toReleaseCase = (name: string, { id = toCustomerId(1), body = {}, setup = [], ...options }: TCaseOptions & { id?: string | null; body?: TJson } = {}) =>
  toCase(name, { id, body }, { ...options, setup: [...CUSTOMERS, ...setup] });

const BAD_CONFIRMS: readonly (readonly [string, TJson])[] = [
  ["as null", null],
  ["as text", "yes"],
  ["as a number", 0],
];

const RELEASE_CASES = [
  toReleaseCase("a release the day before the due day is early", { setup: [DUE_TOMORROW] }),
  toReleaseCase("a release on the due day", { setup: [toDelivered("2026-06-08T04:00:00Z")] }),
  toReleaseCase("a release after the due day", { setup: [toDelivered("2026-06-07T04:00:00Z")] }),
  toReleaseCase("a release one millisecond before midnight in Manila is early", { setup: [DUE_TOMORROW], now: BEFORE_MANILA_MIDNIGHT }),
  toReleaseCase("a release at midnight in Manila on the due day", { setup: [DUE_TOMORROW], now: MANILA_MIDNIGHT }),
  toReleaseCase("a release before the first delivery"),
  toReleaseCase("a release without an interval", { id: toCustomerId(3), setup: [toDelivered("2026-06-14T04:00:00Z", 3)] }),
  toReleaseCase("an early release that is confirmed", { body: { confirmEarly: true }, setup: [DUE_TOMORROW] }),
  toReleaseCase("an early release that is not confirmed", { body: { confirmEarly: false }, setup: [DUE_TOMORROW] }),
  ...BAD_CONFIRMS.map(([name, confirmEarly]) => toReleaseCase(`confirmEarly ${name}`, { body: { confirmEarly }, setup: [DUE_TOMORROW] })),
  toReleaseCase("a customer without a rider comes back unchanged", { id: toCustomerId(2) }),
  toReleaseCase("a customer without a rider and a null confirmEarly", { id: toCustomerId(2), body: { confirmEarly: null } }),
  toReleaseCase("a pending customer", { id: toCustomerId(5), setup: [PENDING] }),
  toReleaseCase("a customer id in capitals", { id: toCustomerId(1).toUpperCase() }),
  toReleaseCase("an unknown customer", { id: UNKNOWN_CUSTOMER_ID }),
  toReleaseCase("a null customer id", { id: null }),
  toReleaseCase("a customer id that is not a uuid", { id: "customer" }),
  toReleaseCase("an unknown customer and a bad body", { id: UNKNOWN_CUSTOMER_ID, body: { confirmEarly: "yes" } }),
  toReleaseCase("a null body", { body: null }),
  toReleaseCase("a list as the body", { body: [] }),
  ...toMemberAccessCases({ permission: "sales.customers_manage", call: (name, options) => toReleaseCase(name, options) }),
];

const STORED_CUSTOMERS = "delete from public.customers";

const toHeld = (riderId: string, ...numbers: readonly number[]) => numbers.map((n) => toCustomerStatement({ n, riderId }));

const toOpen = (...numbers: readonly number[]) => numbers.map((n) => toCustomerStatement({ n }));

const toPreviewCase = (name: string, body: TJson, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { body }, { ...options, setup: [STORED_CUSTOMERS, ...setup] });

const toPreviewBody = (customers: readonly number[], riderIds: readonly string[]) => ({
  customerIds: customers.map(toCustomerId),
  riderIds: [...riderIds],
});

const ONE_NEW: TJsonObject = { customerIds: [toCustomerId(11)], riderIds: [RIDER_ID] };

const BAD_LISTS: readonly (readonly [string, TJson])[] = [
  ["as null", null],
  ["empty", []],
  ["as text", "list"],
  ["with a null item", [null]],
  ["with a number", [5]],
  ["with a text that is not a uuid", ["item"]],
  ["with a bad second item", [RIDER_ID, "item"]],
];

const PREVIEW_CASES = [
  toPreviewCase("the rider with the fewest customers wins", toPreviewBody([11], [RIDER_ID, SECOND_RIDER_ID, MULTI_ID]), {
    setup: [...toHeld(RIDER_ID, 1, 2), ...toHeld(MULTI_ID, 3), ...toOpen(11)],
  }),
  toPreviewCase("a tie goes to the first rider in the list", toPreviewBody([11], [MULTI_ID, SECOND_RIDER_ID, RIDER_ID]), {
    setup: [...toOpen(11), `update public.employees set first_name = 'Zosimo', last_name = 'Zulueta' where id = '${MULTI_ID}'`],
  }),
  toPreviewCase("the count grows with every customer", toPreviewBody([11, 12, 13, 14, 15], [RIDER_ID, SECOND_RIDER_ID]), {
    setup: [...toHeld(RIDER_ID, 1, 2), ...toHeld(SECOND_RIDER_ID, 3), ...toOpen(11, 12, 13, 14, 15)],
  }),
  toPreviewCase("one rider without customers", toPreviewBody([11], [SECOND_RIDER_ID]), { setup: toOpen(11) }),
  toPreviewCase("pending customers count", toPreviewBody([11], [SECOND_RIDER_ID, RIDER_ID]), {
    setup: [
      ...toHeld(RIDER_ID, 1),
      toCustomerStatement({ n: 2, riderId: SECOND_RIDER_ID, status: "pending" }),
      toCustomerStatement({ n: 3, riderId: SECOND_RIDER_ID, status: "pending" }),
      ...toOpen(11),
    ],
  }),
  toPreviewCase("a rider listed twice counts once", toPreviewBody([11, 12, 13], [RIDER_ID, SECOND_RIDER_ID, RIDER_ID]), {
    setup: [...toHeld(SECOND_RIDER_ID, 1), ...toOpen(11, 12, 13)],
  }),
  toPreviewCase("a customer listed twice gets two riders", toPreviewBody([11, 11], [RIDER_ID, SECOND_RIDER_ID]), { setup: toOpen(11) }),
  toPreviewCase("the next lowest rider takes the customer of the lowest", toPreviewBody([1], [RIDER_ID, SECOND_RIDER_ID, MULTI_ID]), {
    setup: [...toHeld(RIDER_ID, 1), ...toHeld(SECOND_RIDER_ID, 2, 3, 4), ...toHeld(MULTI_ID, 5, 6)],
  }),
  toPreviewCase("a rider who loses a customer keeps the count", toPreviewBody([1, 11], [RIDER_ID, SECOND_RIDER_ID]), {
    setup: [...toHeld(RIDER_ID, 1, 2), ...toOpen(11)],
  }),
  toPreviewCase("a customer of an inactive rider", toPreviewBody([1], [RIDER_ID]), {
    setup: [...toHeld(SECOND_RIDER_ID, 1), toInactive(SECOND_RIDER_ID)],
  }),
  toPreviewCase("the only rider has the customer", toPreviewBody([1], [RIDER_ID]), { setup: toHeld(RIDER_ID, 1) }),
  toPreviewCase("the only rider has the second customer", toPreviewBody([11, 1], [RIDER_ID]), {
    setup: [...toHeld(RIDER_ID, 1), ...toOpen(11)],
  }),
  toPreviewCase("the asker in the riders", toPreviewBody([11], [RIDER_ID, OWNER_ID]), { setup: toOpen(11) }),
  toPreviewCase("the asker in capitals", toPreviewBody([11], [RIDER_ID, LETTERED_OWNER_ID.toUpperCase()]), {
    actor: AS_LETTERED_OWNER,
    setup: [...toOpen(11), ...LETTERED_OWNER],
  }),
  toPreviewCase("an unknown rider before the asker", toPreviewBody([11], [UNKNOWN_ID, OWNER_ID]), { setup: toOpen(11) }),
  toPreviewCase("an inactive rider", toPreviewBody([11], [RIDER_ID, SECOND_RIDER_ID]), { setup: [...toOpen(11), toInactive(SECOND_RIDER_ID)] }),
  toPreviewCase("an employee who does not drive", toPreviewBody([11], [RIDER_ID, WASHER_ID]), { setup: toOpen(11) }),
  toPreviewCase("an unknown rider", toPreviewBody([11], [UNKNOWN_ID]), { setup: toOpen(11) }),
  toPreviewCase("an unknown rider in capitals", toPreviewBody([11], [UNKNOWN_LETTERED_ID.toUpperCase()]), { setup: toOpen(11) }),
  toPreviewCase("a washer who got the drive permission", toPreviewBody([11], [WASHER_ID]), {
    setup: [...toOpen(11), ...toGrant(WASHER_ID, "trips.drive")],
  }),
  toPreviewCase("a rider without the drive permission", toPreviewBody([11], [RIDER_ID]), {
    setup: [...toOpen(11), ...toRemoval(RIDER_ID, "trips.drive")],
  }),
  toPreviewCase("two riders who cannot drive, the higher id first", toPreviewBody([11], [UNKNOWN_ID, WASHER_ID]), { setup: toOpen(11) }),
  toPreviewCase("two unknown customers, the higher id first", {
    customerIds: [UNKNOWN_CUSTOMER_ID, LOWER_UNKNOWN_CUSTOMER_ID],
    riderIds: [RIDER_ID],
  }),
  toPreviewCase("an unknown customer in capitals", { customerIds: [UNKNOWN_CUSTOMER_ID.toUpperCase()], riderIds: [RIDER_ID] }),
  toPreviewCase("a bad rider before an unknown customer", { customerIds: [UNKNOWN_CUSTOMER_ID], riderIds: [WASHER_ID] }),
  toPreviewCase("the asker before an unknown customer", { customerIds: [UNKNOWN_CUSTOMER_ID], riderIds: [OWNER_ID] }),
  toPreviewCase(
    "an unknown customer before the rider who has the first one",
    { customerIds: [toCustomerId(1), UNKNOWN_CUSTOMER_ID], riderIds: [RIDER_ID] },
    { setup: toHeld(RIDER_ID, 1) }
  ),
  toPreviewCase("both lists empty", { customerIds: [], riderIds: [] }),
  toPreviewCase("a bad customer list and the asker in the riders", { customerIds: ["item"], riderIds: [OWNER_ID] }),
  ...BAD_LISTS.flatMap(([name, value]) => [
    toPreviewCase(`customerIds ${name}`, { ...ONE_NEW, customerIds: value }, { setup: toOpen(11) }),
    toPreviewCase(`riderIds ${name}`, { ...ONE_NEW, riderIds: value }, { setup: toOpen(11) }),
  ]),
  toPreviewCase(
    "riders and customers in capitals",
    {
      customerIds: [toCustomerId(1).toUpperCase()],
      riderIds: [LETTERED_RIDER_ID.toUpperCase(), SECOND_LETTERED_RIDER_ID.toUpperCase()],
    },
    { setup: [LETTERED_RIDER, SECOND_LETTERED_RIDER, ...toHeld(LETTERED_RIDER_ID, 1), ...toHeld(SECOND_LETTERED_RIDER_ID, 2, 3)] }
  ),
  toPreviewCase("a null body", null),
  toPreviewCase("a list as the body", []),
  ...toMemberAccessCases({
    permission: "sales.customers_manage",
    call: (name, options) => toPreviewCase(name, ONE_NEW, { ...options, setup: [...(options.setup ?? []), ...toOpen(11)] }),
  }),
];

const toAssignment = (customer: number, riderId: string): TAssignment => ({ customerId: toCustomerId(customer), riderId });

const toCommitBodyCase = (name: string, body: TJson, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { body }, { ...options, setup: [...CUSTOMERS, ...setup] });

const toCommitCase = (name: string, assignments: TJson, options: TCaseOptions = {}) => toCommitBodyCase(name, { assignments }, options);

const COMMIT_CASES = [
  toCommitCase("one customer gets a rider", [toAssignment(2, RIDER_ID)]),
  toCommitCase("three customers listed against their id order", [
    toAssignment(3, SECOND_RIDER_ID),
    toAssignment(2, SECOND_RIDER_ID),
    toAssignment(1, MULTI_ID),
  ]),
  toCommitCase("the same pair twice", [toAssignment(1, SECOND_RIDER_ID), toAssignment(1, SECOND_RIDER_ID)]),
  toCommitCase("a customer without a rider listed with two riders", [toAssignment(2, RIDER_ID), toAssignment(2, SECOND_RIDER_ID)]),
  toCommitCase("a customer sent away and back to the first rider", [toAssignment(1, SECOND_RIDER_ID), toAssignment(1, RIDER_ID)]),
  toCommitCase("a good assignment before one to the same rider", [toAssignment(2, SECOND_RIDER_ID), toAssignment(1, RIDER_ID)]),
  toCommitCase("the same rider in capitals", [toAssignment(6, LETTERED_RIDER_ID.toUpperCase())], {
    setup: [LETTERED_RIDER, ...toHeld(LETTERED_RIDER_ID, 6)],
  }),
  toCommitCase("a new rider and a customer id in capitals", [{ customerId: toCustomerId(1).toUpperCase(), riderId: LETTERED_RIDER_ID.toUpperCase() }], {
    setup: [LETTERED_RIDER],
  }),
  toCommitCase("the asker as the rider", [toAssignment(1, OWNER_ID)]),
  toCommitCase("an unknown rider before the asker", [toAssignment(2, UNKNOWN_ID), toAssignment(1, OWNER_ID)]),
  toCommitCase("the asker in capitals", [toAssignment(1, LETTERED_OWNER_ID.toUpperCase())], { actor: AS_LETTERED_OWNER, setup: LETTERED_OWNER }),
  toCommitCase("an inactive rider", [toAssignment(1, SECOND_RIDER_ID)], { setup: [toInactive(SECOND_RIDER_ID)] }),
  toCommitCase("an employee who does not drive", [toAssignment(1, WASHER_ID)]),
  toCommitCase("an unknown rider", [toAssignment(1, UNKNOWN_ID)]),
  toCommitCase("an unknown rider in capitals", [toAssignment(1, UNKNOWN_LETTERED_ID.toUpperCase())]),
  toCommitCase("two riders who cannot drive, the higher id first", [toAssignment(1, UNKNOWN_ID), toAssignment(2, WASHER_ID)]),
  toCommitCase("a bad rider before an unknown customer", [toAssignment(999, WASHER_ID)]),
  toCommitCase("an unknown customer before the same rider", [toAssignment(1, RIDER_ID), toAssignment(999, SECOND_RIDER_ID)]),
  toCommitCase("two unknown customers, the higher id first", [toAssignment(999, SECOND_RIDER_ID), toAssignment(998, SECOND_RIDER_ID)]),
  toCommitCase("an unknown customer in capitals", [{ customerId: UNKNOWN_CUSTOMER_ID.toUpperCase(), riderId: RIDER_ID }]),
  toCommitCase("a pending customer", [toAssignment(5, SECOND_RIDER_ID)], { setup: [PENDING] }),
  toCommitCase("a bad rider id before a bad customer id", [
    { customerId: toCustomerId(2), riderId: "item" },
    { customerId: "item", riderId: SECOND_RIDER_ID },
  ]),
  toCommitCase("a bad item after the asker", [toAssignment(1, OWNER_ID), { customerId: "item", riderId: SECOND_RIDER_ID }]),
  toCommitCase("a null item", [null]),
  toCommitCase("an item without a customer", [{ riderId: RIDER_ID }]),
  toCommitCase("an item without a rider", [{ customerId: toCustomerId(1) }]),
  toCommitCase("an empty list", []),
  toCommitCase("a null list", null),
  toCommitBodyCase("no list", {}),
  toCommitBodyCase("a null body", null),
  toCommitBodyCase("a list as the body", []),
  ...toMemberAccessCases({
    permission: "sales.customers_manage",
    call: (name, options) => toCommitCase(name, [toAssignment(2, SECOND_RIDER_ID)], options),
  }),
];

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toReleaseCall = (customer: number) => toCall("release_customer", { id: toCustomerId(customer), body: {} });

const toCommitCall = (...assignments: readonly TAssignment[]) => toCall("commit_distribution", { body: { assignments: [...assignments] } });

const toUpdateCall = (customer: number, body: TJsonObject) => toCall("update_customer", { id: toCustomerId(customer), body });

const toApproveCall = (customer: number) => toCall("approve_customer", { id: toCustomerId(customer) });

const DUE_LATER = [toCustomerStatement({ n: 6, riderId: RIDER_ID, interval: 30 }), toDelivered("2026-06-01T04:00:00Z", 6)];

export const customerAssignmentCases: TCasesByFunction = {
  list_customer_ownerships: {
    ...rpcContract.list_customer_ownerships,
    cases: LIST_CASES,
    races: [],
  },
  release_customer: {
    ...rpcContract.release_customer,
    cases: RELEASE_CASES,
    races: [
      { name: "two releases", setup: [...CUSTOMERS, DUE_TOMORROW], first: toReleaseCall(1), second: toReleaseCall(1) },
      {
        name: "the interval changes before the release",
        setup: DUE_LATER,
        first: toUpdateCall(6, { deliveryIntervalDays: 1 }),
        second: toReleaseCall(6),
      },
      { name: "a commit gives a rider before the release", setup: CUSTOMERS, first: toCommitCall(toAssignment(2, RIDER_ID)), second: toReleaseCall(2) },
      { name: "a release before a commit to another rider", setup: CUSTOMERS, first: toReleaseCall(1), second: toCommitCall(toAssignment(1, SECOND_RIDER_ID)) },
      { name: "an approval before the release", setup: [PENDING], first: toApproveCall(5), second: toReleaseCall(5) },
      { name: "another customer does not wait", setup: CUSTOMERS, first: toReleaseCall(1), second: toReleaseCall(3) },
    ],
  },
  preview_distribution: {
    ...rpcContract.preview_distribution,
    cases: PREVIEW_CASES,
    races: [],
  },
  commit_distribution: {
    ...rpcContract.commit_distribution,
    cases: COMMIT_CASES,
    races: [
      {
        name: "two lists in opposite order",
        setup: [...CUSTOMERS, OTHER_OPEN],
        first: toCommitCall(toAssignment(2, SECOND_RIDER_ID), toAssignment(4, SECOND_RIDER_ID)),
        second: toCommitCall(toAssignment(4, MULTI_ID), toAssignment(2, MULTI_ID)),
      },
      {
        name: "the same pairs twice",
        setup: CUSTOMERS,
        first: toCommitCall(toAssignment(1, SECOND_RIDER_ID), toAssignment(3, SECOND_RIDER_ID)),
        second: toCommitCall(toAssignment(1, SECOND_RIDER_ID), toAssignment(3, SECOND_RIDER_ID)),
      },
      {
        name: "a commit moves the customer before a release",
        setup: CUSTOMERS,
        first: toCommitCall(toAssignment(1, SECOND_RIDER_ID)),
        second: toReleaseCall(1),
      },
      { name: "a release before a commit gives the rider back", setup: CUSTOMERS, first: toReleaseCall(1), second: toCommitCall(toAssignment(1, RIDER_ID)) },
      {
        name: "a commit before an update to the same rider",
        setup: CUSTOMERS,
        first: toCommitCall(toAssignment(1, SECOND_RIDER_ID)),
        second: toUpdateCall(1, { riderId: SECOND_RIDER_ID }),
      },
      {
        name: "an update to the target rider before the commit",
        setup: CUSTOMERS,
        first: toUpdateCall(1, { riderId: SECOND_RIDER_ID }),
        second: toCommitCall(toAssignment(1, SECOND_RIDER_ID)),
      },
      { name: "an approval before the commit", setup: [PENDING], first: toApproveCall(5), second: toCommitCall(toAssignment(5, SECOND_RIDER_ID)) },
      { name: "a commit before the approval", setup: [PENDING], first: toCommitCall(toAssignment(5, SECOND_RIDER_ID)), second: toApproveCall(5) },
      {
        name: "another customer does not wait",
        setup: CUSTOMERS,
        first: toCommitCall(toAssignment(1, SECOND_RIDER_ID)),
        second: toCommitCall(toAssignment(3, SECOND_RIDER_ID)),
      },
    ],
  },
};
