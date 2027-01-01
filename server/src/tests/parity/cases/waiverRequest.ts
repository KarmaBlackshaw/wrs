import { rpcContract } from "@wrs/contract/rpc/index";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, WASHER_ID } from "./support/employeeIds.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toMemberAccessCases } from "./support/toMemberAccessCases.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toWaiverRequestId } from "./support/toWaiverRequestId.ts";
import { toWaiverRequestStatement } from "./support/toWaiverRequestStatement.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string } };

const NOW = "2026-06-15T04:00:00.000Z";
const EARLIER = "2026-06-01T02:03:04.567Z";
const LATER = "2026-06-02T02:03:04.567Z";

const AS_CASHIER = { actorId: CASHIER_ID, workspace: "cashier" };

const UNKNOWN_CUSTOMER_ID = toCustomerId(999);
const UNKNOWN_REQUEST_ID = toWaiverRequestId(999);
const NEW_REQUEST_ID = toWaiverRequestId(500);

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup,
  now: NOW,
  ...actor,
});

const CUSTOMERS = [
  toCustomerStatement({ n: 1, firstName: "Uma", lastName: "Parity" }),
  toCustomerStatement({ n: 2, firstName: "Vera", lastName: "Other" }),
  toCustomerStatement({ n: 3, firstName: "Wena", lastName: "Waived", isDepositWaived: true }),
];

const REQUEST = toWaiverRequestStatement({ n: 1, createdAt: EARLIER });

const toCreateCase = (name: string, body: TJson, { setup = [], actor = AS_CASHIER }: TCaseOptions = {}) =>
  toCase(name, { body }, { actor, setup: [...CUSTOMERS, ...setup] });

const FOR_FIRST: TJsonObject = { customerId: toCustomerId(1) };

const BAD_IDS: readonly (readonly [string, TJson])[] = [
  ["as null", null],
  ["as text", "request"],
  ["as a number", 5],
];

const toCounterGrant = (employeeId: string) => toOverrideStatements({ employeeId, effect: "grant", codes: ["sales.counter"] });

const CREATE_CASES = [
  toCreateCase("a new request", FOR_FIRST),
  toCreateCase("a new request with an id", { ...FOR_FIRST, id: NEW_REQUEST_ID }),
  toCreateCase("an id and a customer id in capitals", { customerId: toCustomerId(1).toUpperCase(), id: NEW_REQUEST_ID.toUpperCase() }),
  toCreateCase(
    "the id of a pending request that is not the oldest",
    { ...FOR_FIRST, id: toWaiverRequestId(2) },
    { setup: [REQUEST, toWaiverRequestStatement({ n: 2, createdAt: LATER })] }
  ),
  toCreateCase(
    "the id of an approved request",
    { ...FOR_FIRST, id: toWaiverRequestId(1) },
    { setup: [toWaiverRequestStatement({ n: 1, status: "approved" })] }
  ),
  toCreateCase("the id of a rejected request", { ...FOR_FIRST, id: toWaiverRequestId(1) }, { setup: [toWaiverRequestStatement({ n: 1, status: "rejected" })] }),
  toCreateCase(
    "the id of a request of another customer",
    { ...FOR_FIRST, id: toWaiverRequestId(1) },
    { setup: [toWaiverRequestStatement({ n: 1, customer: 2 })] }
  ),
  toCreateCase("a stored id with an unknown customer", { customerId: UNKNOWN_CUSTOMER_ID, id: toWaiverRequestId(1) }, { setup: [REQUEST] }),
  toCreateCase("a pending request of another employee", FOR_FIRST, { setup: [toWaiverRequestStatement({ n: 1, requestedBy: MULTI_ID })] }),
  toCreateCase("two pending requests give the older", FOR_FIRST, {
    setup: [toWaiverRequestStatement({ n: 1, createdAt: LATER }), toWaiverRequestStatement({ n: 2, createdAt: EARLIER })],
  }),
  toCreateCase("two pending requests of one time give the lower id", FOR_FIRST, {
    setup: [toWaiverRequestStatement({ n: 2, createdAt: EARLIER }), toWaiverRequestStatement({ n: 1, createdAt: EARLIER })],
  }),
  toCreateCase("only decided requests give a new one", FOR_FIRST, {
    setup: [toWaiverRequestStatement({ n: 1, status: "approved" }), toWaiverRequestStatement({ n: 2, status: "rejected" })],
  }),
  toCreateCase("a pending request of another customer gives a new one", FOR_FIRST, { setup: [toWaiverRequestStatement({ n: 1, customer: 2 })] }),
  toCreateCase("a waived customer gets a new request", { customerId: toCustomerId(3) }),
  toCreateCase("an unknown customer", { customerId: UNKNOWN_CUSTOMER_ID }),
  toCreateCase("an unknown customer in capitals", { customerId: UNKNOWN_CUSTOMER_ID.toUpperCase() }),
  ...BAD_IDS.map(([name, id]) => toCreateCase(`id ${name}`, { ...FOR_FIRST, id })),
  ...BAD_IDS.map(([name, customerId]) => toCreateCase(`customerId ${name}`, { customerId })),
  toCreateCase("no customer id", {}),
  toCreateCase("a bad id and a bad customer id", { id: "request", customerId: "customer" }),
  toCreateCase("a stored id with a bad customer id", { id: toWaiverRequestId(1), customerId: "customer" }, { setup: [REQUEST] }),
  toCreateCase("a null body", null),
  toCreateCase("a list as the body", []),
  toCreateCase("the owner from the owner workspace", FOR_FIRST, { actor: AS_OWNER }),
  toCreateCase("the owner from the cashier workspace", FOR_FIRST, { actor: { actorId: OWNER_ID, workspace: "cashier" } }),
  toCreateCase("a rider with the permission from the rider workspace", FOR_FIRST, {
    actor: { actorId: RIDER_ID, workspace: "rider" },
    setup: toCounterGrant(RIDER_ID),
  }),
  toCreateCase("a rider without the permission in the cashier workspace", FOR_FIRST, { actor: { actorId: RIDER_ID, workspace: "cashier" } }),
  toCreateCase("a washer with the permission from the cashier workspace", FOR_FIRST, {
    actor: { actorId: WASHER_ID, workspace: "cashier" },
    setup: toCounterGrant(WASHER_ID),
  }),
];

const toHeld = ({ n, customer = 1, qty, containerType, isReturn }: { n: number; customer?: number; qty: number; containerType?: string; isReturn?: boolean }) =>
  toContainerMovementStatement({ n, customer, qty, containerType, isReturn });

const BOTH_HELD = [toHeld({ n: 1, qty: 3 }), toHeld({ n: 2, qty: 2, containerType: "slim" })];

const toApproveCase = (name: string, { id = toWaiverRequestId(1), setup = [], ...options }: TCaseOptions & { id?: string | null } = {}) =>
  toCase(name, { id }, { ...options, setup: [...CUSTOMERS, ...setup] });

const ADD_JUG_TYPE = "insert into public.container_types (code, deliverable, deposit_amount) values ('jug', false, 500)";
const FREE_ROUND_TYPE = "update public.container_types set deposit_amount = 0 where code = 'round'";

const APPROVE_CASES = [
  toApproveCase("round and slim containers held", { setup: [REQUEST, ...BOTH_HELD] }),
  toApproveCase("one type held", { setup: [REQUEST, toHeld({ n: 1, qty: 4 })] }),
  toApproveCase("a third type held", { setup: [REQUEST, ADD_JUG_TYPE, toHeld({ n: 1, qty: 4, containerType: "jug" })] }),
  toApproveCase("nothing held", { setup: [REQUEST] }),
  toApproveCase("held comes to zero and below zero", {
    setup: [REQUEST, toHeld({ n: 1, qty: 2 }), toHeld({ n: 2, qty: 2, isReturn: true }), toHeld({ n: 3, qty: 1, containerType: "slim", isReturn: true })],
  }),
  toApproveCase("a type with a deposit of zero", { setup: [REQUEST, FREE_ROUND_TYPE, toHeld({ n: 1, qty: 2 })] }),
  toApproveCase("containers of another customer are left out", {
    setup: [REQUEST, toHeld({ n: 1, qty: 1 }), toHeld({ n: 2, customer: 2, qty: 5 })],
  }),
  toApproveCase("a customer who is waived already", {
    setup: [toWaiverRequestStatement({ n: 1, customer: 3 }), toHeld({ n: 1, customer: 3, qty: 2 })],
  }),
  toApproveCase("another pending request of the customer stays pending", {
    id: toWaiverRequestId(2),
    setup: [REQUEST, toWaiverRequestStatement({ n: 2, createdAt: LATER }), ...BOTH_HELD],
  }),
  toApproveCase("an approved request", { setup: [toWaiverRequestStatement({ n: 1, status: "approved" }), ...BOTH_HELD] }),
  toApproveCase("a rejected request", { setup: [toWaiverRequestStatement({ n: 1, status: "rejected" }), ...BOTH_HELD] }),
  toApproveCase("an unknown request", { id: UNKNOWN_REQUEST_ID }),
  toApproveCase("a null request id", { id: null }),
  toApproveCase("a request id in capitals", { id: toWaiverRequestId(1).toUpperCase(), setup: [REQUEST, ...BOTH_HELD] }),
  toApproveCase("a request id that is not a uuid", { id: "request" }),
  ...toMemberAccessCases({
    permission: "sales.customers_manage",
    call: (name, options) => toApproveCase(name, { ...options, setup: [...(options.setup ?? []), REQUEST, ...BOTH_HELD] }),
  }),
];

type TRejectOptions = TCaseOptions & { id?: string | null; body?: TJson };

const toRejectCase = (name: string, { id = toWaiverRequestId(1), body = { reason: "Duplicate" }, setup = [REQUEST], ...options }: TRejectOptions = {}) =>
  toCase(name, { id, body }, { ...options, setup: [...CUSTOMERS, ...BOTH_HELD, ...setup] });

const GOOD_REASONS: readonly (readonly [string, string])[] = [
  ["with spaces around it", " \u00A0Duplicate account\u3000 "],
  ["of 255 characters", "a".repeat(255)],
  ["of 255 emoji", "😀".repeat(255)],
  ["of 255 characters with spaces around it", `  ${"a".repeat(255)}  `],
];

const BAD_REASONS: readonly (readonly [string, TJson])[] = [
  ["of 256 characters", "a".repeat(256)],
  ["of only spaces", "   "],
  ["as empty text", ""],
  ["as null", null],
  ["as a number", 5],
];

const REJECT_CASES = [
  ...GOOD_REASONS.map(([name, reason]) => toRejectCase(`a reason ${name}`, { body: { reason } })),
  ...BAD_REASONS.map(([name, reason]) => toRejectCase(`a reason ${name}`, { body: { reason } })),
  toRejectCase("no reason", { body: {} }),
  toRejectCase("a null body", { body: null }),
  toRejectCase("a list as the body", { body: [] }),
  toRejectCase("an unknown request and a bad body", { id: UNKNOWN_REQUEST_ID, body: {} }),
  toRejectCase("a decided request and a bad body", { body: {}, setup: [toWaiverRequestStatement({ n: 1, status: "approved" })] }),
  toRejectCase("an unknown request", { id: UNKNOWN_REQUEST_ID }),
  toRejectCase("a null request id", { id: null }),
  toRejectCase("a request id in capitals", { id: toWaiverRequestId(1).toUpperCase() }),
  toRejectCase("a request id that is not a uuid", { id: "request" }),
  toRejectCase("an approved request", { setup: [toWaiverRequestStatement({ n: 1, status: "approved" })] }),
  toRejectCase("a rejected request", { setup: [toWaiverRequestStatement({ n: 1, status: "rejected" })] }),
  ...toMemberAccessCases({
    permission: "sales.customers_manage",
    call: (name, options) => toRejectCase(name, { ...options, setup: [...(options.setup ?? []), REQUEST] }),
  }),
];

const toCall = (fn: string, args: TJsonObject, actor = AS_OWNER): TRaceCall => ({ fn, args, now: NOW, ...actor });

const toCreateCall = (body: TJsonObject, actor = AS_CASHIER) => toCall("create_waiver_request", { body }, actor);

const toApproveCall = (n: number) => toCall("approve_waiver_request", { id: toWaiverRequestId(n) });

const toRejectCall = (n: number, reason = "Duplicate") => toCall("reject_waiver_request", { id: toWaiverRequestId(n), body: { reason } });

const TAKE_BACK_CALL = toCall("set_customer_deposit_waiver", { id: toCustomerId(1), body: { waived: false } });

const PENDING_SETUP = [...CUSTOMERS, REQUEST, ...BOTH_HELD];

export const waiverRequestCases: TCasesByFunction = {
  create_waiver_request: {
    ...rpcContract.create_waiver_request,
    cases: CREATE_CASES,
    races: [
      { name: "two employees ask for one customer", setup: CUSTOMERS, first: toCreateCall(FOR_FIRST), second: toCreateCall(FOR_FIRST, AS_OWNER) },
      {
        name: "two creates with one new id",
        setup: CUSTOMERS,
        first: toCreateCall({ ...FOR_FIRST, id: NEW_REQUEST_ID }),
        second: toCreateCall({ ...FOR_FIRST, id: NEW_REQUEST_ID }),
      },
      {
        name: "one new id for two customers",
        setup: CUSTOMERS,
        first: toCreateCall({ ...FOR_FIRST, id: NEW_REQUEST_ID }),
        second: toCreateCall({ customerId: toCustomerId(2), id: NEW_REQUEST_ID }),
      },
      { name: "an approval before a create", setup: PENDING_SETUP, first: toApproveCall(1), second: toCreateCall(FOR_FIRST) },
      { name: "a create before an approval", setup: PENDING_SETUP, first: toCreateCall(FOR_FIRST), second: toApproveCall(1) },
      { name: "a rejection before a create", setup: PENDING_SETUP, first: toRejectCall(1), second: toCreateCall(FOR_FIRST) },
    ],
  },
  approve_waiver_request: {
    ...rpcContract.approve_waiver_request,
    cases: APPROVE_CASES,
    races: [
      { name: "two approvals", setup: PENDING_SETUP, first: toApproveCall(1), second: toApproveCall(1) },
      { name: "an approval before a rejection", setup: PENDING_SETUP, first: toApproveCall(1), second: toRejectCall(1) },
      { name: "a rejection before an approval", setup: PENDING_SETUP, first: toRejectCall(1), second: toApproveCall(1) },
      { name: "an approval before the waiver is removed", setup: PENDING_SETUP, first: toApproveCall(1), second: TAKE_BACK_CALL },
      { name: "the waiver is removed before an approval", setup: PENDING_SETUP, first: TAKE_BACK_CALL, second: toApproveCall(1) },
      {
        name: "two requests of one customer",
        setup: [...PENDING_SETUP, toWaiverRequestStatement({ n: 2, createdAt: LATER })],
        first: toApproveCall(1),
        second: toApproveCall(2),
      },
      {
        name: "two customers do not wait",
        setup: [...PENDING_SETUP, toWaiverRequestStatement({ n: 2, customer: 2 })],
        first: toApproveCall(1),
        second: toApproveCall(2),
      },
    ],
  },
  reject_waiver_request: {
    ...rpcContract.reject_waiver_request,
    cases: REJECT_CASES,
    races: [{ name: "two rejections with two reasons", setup: PENDING_SETUP, first: toRejectCall(1), second: toRejectCall(1, "Again") }],
  },
};
