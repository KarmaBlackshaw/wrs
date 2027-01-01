import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall, TWrittenCase } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { RIDER_ROLE_ID } from "./support/roleIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";

type TActorCall = { actorId: string; workspace: string };

type TCaseOptions = { setup?: readonly string[]; actor?: TActorCall; now?: string };

const NOW = "2026-06-15T04:00:00.000Z";
const BEFORE_MANILA_MIDNIGHT = "2026-06-15T15:59:59.999Z";
const MANILA_MIDNIGHT = "2026-06-15T16:00:00.000Z";
const MAX = 2_147_483_647;

const LETTERED_RIDER_ID = "00000000-0000-4000-a720-0000000000ab";

const UNKNOWN_CUSTOMER_ID = toCustomerId(999);
const NEW_CUSTOMER_ID = toCustomerId(500);

const LETTERED_RIDER = `insert into public.employees (id, created_at, updated_at, username, active, hire_date, first_name, last_name, role_id)
  values ('${LETTERED_RIDER_ID}', '${SETUP_TIME}', '${SETUP_TIME}', 'lettered', true, '2026-01-01', 'Lito', 'Letters', '${RIDER_ROLE_ID}')`;

const toGrant = (employeeId: string, codes: readonly string[]) => toOverrideStatements({ employeeId, effect: "grant", codes });
const toRemoval = (employeeId: string, codes: readonly string[]) => toOverrideStatements({ employeeId, effect: "remove", codes });
const toInactive = (actorId: string) => toActiveStatement({ actorId, isActive: false });

const OWNER_CASHIER: TActorCall = { actorId: OWNER_ID, workspace: "cashier" };
const OWNER_RIDER: TActorCall = { actorId: OWNER_ID, workspace: "rider" };
const CASHIER: TActorCall = { actorId: CASHIER_ID, workspace: "cashier" };
const CASHIER_AS_OWNER: TActorCall = { actorId: CASHIER_ID, workspace: "owner" };
const RIDER: TActorCall = { actorId: RIDER_ID, workspace: "rider" };
const RIDER_AS_OWNER: TActorCall = { actorId: RIDER_ID, workspace: "owner" };
const RIDER_AS_CASHIER: TActorCall = { actorId: RIDER_ID, workspace: "cashier" };
const MULTI_CASHIER: TActorCall = { actorId: MULTI_ID, workspace: "cashier" };
const MULTI_RIDER: TActorCall = { actorId: MULTI_ID, workspace: "rider" };
const WASHER_AS_OWNER: TActorCall = { actorId: WASHER_ID, workspace: "owner" };
const WASHER_AS_CASHIER: TActorCall = { actorId: WASHER_ID, workspace: "cashier" };

const BAD_TEXTS: readonly (readonly [string, TJson])[] = [
  ["as a number", 5],
  ["as null", null],
  ["as empty text", ""],
  ["as only spaces", "   "],
];

const toCase = (name: string, args: TJsonObject, { setup = [], actor = AS_OWNER, now = NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args,
  setup,
  now,
  ...actor,
});

const toMemberAccessCases = (call: (name: string, options: TCaseOptions) => TWrittenCase) => {
  const manage = ["sales.customers_manage"];

  return [
    call("the owner from the cashier workspace", { actor: OWNER_CASHIER }),
    call("the owner from the rider workspace", { actor: OWNER_RIDER }),
    call("a cashier with the permission from the cashier workspace", { actor: CASHIER, setup: toGrant(CASHIER_ID, manage) }),
    call("a cashier with the permission from the owner workspace", { actor: CASHIER_AS_OWNER, setup: toGrant(CASHIER_ID, manage) }),
    call("a rider with the permission from the rider workspace", { actor: RIDER, setup: toGrant(RIDER_ID, manage) }),
    call("an employee with two workspaces and the permission", { actor: MULTI_RIDER, setup: toGrant(MULTI_ID, manage) }),
    call("an employee with two workspaces without the permission", { actor: MULTI_CASHIER }),
  ];
};

const NEW_BODY: TJsonObject = { firstName: "Paula", lastName: "Newcomer", phone: "0999-200-0001", address: "Purok 7" };

const EXISTING = toCustomerStatement({ n: 1, firstName: "José", lastName: "Parity", phone: "0999-100-1" });
const TAKEN_PHONE = "0999-100-1";
const TAKEN_NAME: TJsonObject = { firstName: "José", lastName: "Parity" };

const toCreateCase = (name: string, changes: TJsonObject = {}, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { body: { ...NEW_BODY, ...changes } }, { ...options, setup: [EXISTING, ...setup] });

const toRawCreateCase = (name: string, body: TJson, options: TCaseOptions = {}) => toCase(name, { body }, options);

const SAME_NAMES = [
  toCustomerStatement({ n: 7, firstName: "lorna", lastName: "DIZON", createdAt: "2026-03-01T00:00:00Z" }),
  toCustomerStatement({ n: 6, firstName: "LORNA", lastName: "dizon", createdAt: "2026-03-01T00:00:00Z" }),
  toCustomerStatement({ n: 4, firstName: "Lorna", lastName: "Dizon", createdAt: "2026-02-01T00:00:00Z" }),
  toCustomerStatement({ n: 8, firstName: "Lorna", lastName: "Dizon", createdAt: "2026-01-15T00:00:00Z" }),
];

const CREATE_BAD_FIELDS: readonly (readonly [string, readonly (readonly [string, TJson])[]])[] = [
  ["id", [...BAD_TEXTS, ["that is not a uuid", "customer"], ["with one character too many", `${NEW_CUSTOMER_ID}0`]]],
  ["firstName", [...BAD_TEXTS, ["of 256 characters", "a".repeat(256)]]],
  ["lastName", [...BAD_TEXTS, ["of 256 characters", "a".repeat(256)]]],
  ["phone", [...BAD_TEXTS, ["of 33 characters", "1".repeat(33)]]],
  ["address", BAD_TEXTS],
  ["riderId", [...BAD_TEXTS, ["that is not a uuid", "rider"], ["with one character too many", `${RIDER_ID}0`]]],
  [
    "deliveryIntervalDays",
    [
      ["as text", "7"],
      ["as null", null],
      ["as empty text", ""],
      ["as only spaces", "   "],
      ["of 0", 0],
      ["of 366", 366],
      ["with a fraction", 1.5],
    ],
  ],
  [
    "allowDuplicateName",
    [
      ["as text", "true"],
      ["as a number", 1],
      ["as null", null],
      ["as empty text", ""],
      ["as only spaces", "   "],
    ],
  ],
];

const CREATE_CASES = [
  toCreateCase("the owner creates an active customer with every field", {
    id: NEW_CUSTOMER_ID,
    firstName: "  Paula  ",
    lastName: " Newcomer ",
    phone: " 0999-200-0001 ",
    address: " Purok 7 ",
    riderId: RIDER_ID,
    deliveryIntervalDays: 7,
  }),
  toCreateCase("the owner creates a customer with only the required fields"),
  toCreateCase("spaces of other kinds are trimmed", { firstName: "\u00A0Paula\u3000", lastName: "\uFEFFNewcomer\u2028" }),
  toCreateCase("names of 255 characters and a phone of 32", { firstName: "a".repeat(255), lastName: "b".repeat(255), phone: "1".repeat(32) }),
  toCreateCase("a first name of 255 emoji", { firstName: "😀".repeat(255) }),
  toCreateCase("a long address", { address: "a".repeat(3000) }),
  toCreateCase("an interval of 1", { deliveryIntervalDays: 1 }),
  toCreateCase("an interval of 365", { deliveryIntervalDays: 365 }),

  toCreateCase(
    "only the counter permission in the owner workspace gives a pending customer without the rider",
    { riderId: RIDER_ID },
    { actor: WASHER_AS_OWNER, setup: toGrant(WASHER_ID, ["sales.counter", "sales.view"]) }
  ),
  toCreateCase(
    "only the counter permission in the owner workspace ignores an unknown rider",
    { riderId: UNKNOWN_ID },
    { actor: WASHER_AS_OWNER, setup: toGrant(WASHER_ID, ["sales.counter", "sales.view"]) }
  ),
  toCreateCase(
    "only the manage permission in the cashier workspace gives a pending customer",
    { riderId: RIDER_ID },
    { actor: WASHER_AS_CASHIER, setup: toGrant(WASHER_ID, ["sales.customers_manage", "trips.dispatch"]) }
  ),
  toCreateCase(
    "a cashier with both permissions gets a pending customer without the rider",
    { riderId: RIDER_ID },
    { actor: CASHIER, setup: toGrant(CASHIER_ID, ["sales.customers_manage"]) }
  ),
  toCreateCase(
    "a cashier with both permissions in the owner workspace gets an active customer",
    { riderId: RIDER_ID },
    { actor: CASHIER_AS_OWNER, setup: toGrant(CASHIER_ID, ["sales.customers_manage"]) }
  ),
  toCreateCase("a cashier with a rider that does not exist", { riderId: UNKNOWN_ID }, { actor: CASHIER }),
  toCreateCase("the owner in the cashier workspace gets a pending customer", { riderId: RIDER_ID }, { actor: OWNER_CASHIER }),
  toCreateCase("an employee with two workspaces in the cashier one", { riderId: RIDER_ID }, { actor: MULTI_CASHIER }),
  toCreateCase("a rider with the counter permission in the cashier workspace", {}, { actor: RIDER_AS_CASHIER, setup: toGrant(RIDER_ID, ["sales.counter"]) }),
  toCreateCase(
    "a rider with the manage permission in the owner workspace",
    { riderId: RIDER_ID },
    { actor: RIDER_AS_OWNER, setup: toGrant(RIDER_ID, ["sales.customers_manage"]) }
  ),
  toCreateCase("the owner is refused in the rider workspace", {}, { actor: OWNER_RIDER }),
  toCreateCase("an employee with two workspaces is refused in the rider one", {}, { actor: MULTI_RIDER }),
  toCreateCase("a rider with the counter permission is refused in the rider workspace", {}, { actor: RIDER, setup: toGrant(RIDER_ID, ["sales.counter"]) }),
  toCreateCase(
    "a rider with the manage permission is refused in the rider workspace",
    {},
    { actor: RIDER, setup: toGrant(RIDER_ID, ["sales.customers_manage"]) }
  ),
  toCreateCase("a driver without the counter or manage permission is refused", {}, { actor: RIDER_AS_CASHIER, setup: toGrant(RIDER_ID, ["trips.dispatch"]) }),
  toCreateCase("the rider workspace is refused before a bad body is read", { firstName: 5 }, { actor: OWNER_RIDER }),
  toCreateCase("the rider workspace is refused before a taken phone is found", { phone: TAKEN_PHONE }, { actor: OWNER_RIDER }),
  toRawCreateCase("the rider workspace is refused before a null body", null, { actor: OWNER_RIDER }),

  toCreateCase("an inactive rider", { riderId: SECOND_RIDER_ID }, { setup: [toInactive(SECOND_RIDER_ID)] }),
  toCreateCase("a rider without the drive permission", { riderId: SECOND_RIDER_ID }, { setup: toRemoval(SECOND_RIDER_ID, ["trips.drive"]) }),
  toCreateCase("an employee who got the drive permission", { riderId: WASHER_ID }, { setup: toGrant(WASHER_ID, ["trips.drive"]) }),
  toCreateCase("an unknown rider", { riderId: UNKNOWN_ID }),
  toCreateCase("an unknown rider in capitals", { riderId: LETTERED_RIDER_ID.toUpperCase() }),
  toCreateCase("a rider id in capitals", { riderId: LETTERED_RIDER_ID.toUpperCase() }, { setup: [LETTERED_RIDER] }),

  toCreateCase("the same name in another letter case", { firstName: "jOSÉ", lastName: "PARITY" }),
  toCreateCase("the same accented name in lower case", { firstName: "josé", lastName: "parity" }),
  toCreateCase(
    "the same name with a letter that only JavaScript lowers",
    { firstName: "\u{16EA0}", lastName: "Parity" },
    { setup: [toCustomerStatement({ n: 9120, firstName: "\u{16EA0}", lastName: "Parity" })] }
  ),
  toCreateCase("the same name after trimming", { firstName: "  José ", lastName: " Parity  " }),
  toCreateCase("the same name without the accent", { firstName: "Jose", lastName: "Parity" }),
  toCreateCase("only the first name is the same", { firstName: "José" }),
  toCreateCase("only the last name is the same", { lastName: "Parity" }),
  toCreateCase("several customers with the name come by time and then id", { firstName: "Lorna", lastName: "Dizon" }, { setup: SAME_NAMES }),
  toCreateCase("a taken name is allowed on request", { ...TAKEN_NAME, allowDuplicateName: true }),
  toCreateCase("a taken name is refused when not allowed", { ...TAKEN_NAME, allowDuplicateName: false }),
  toCreateCase("a taken name is refused by default", TAKEN_NAME),

  toCreateCase("a taken phone", { phone: TAKEN_PHONE }),
  toCreateCase("a taken phone after trimming", { phone: `  ${TAKEN_PHONE}  ` }),
  toCreateCase("a taken phone is refused even when the name may repeat", { phone: TAKEN_PHONE, allowDuplicateName: true }),
  toCreateCase("the same number written another way", { phone: "09991001" }),
  toCreateCase("the same phone in another letter case", { phone: "ABC-1" }, { setup: [toCustomerStatement({ n: 2, phone: "abc-1" })] }),

  toCreateCase("a given id in capitals is answered in lower case", { id: NEW_CUSTOMER_ID.toUpperCase() }),
  toCreateCase("an id that exists already", { id: toCustomerId(1) }),
  toCreateCase("the nil uuid as the id", { id: "00000000-0000-0000-0000-000000000000" }),
  toCreateCase("an id with no uuid version", { id: "00000000-0000-0000-0000-000000000001" }),

  toCreateCase("bad id and bad first name", { id: "x", firstName: "" }),
  toCreateCase("bad first and last name", { firstName: "", lastName: "" }),
  toCreateCase("bad last name and phone", { lastName: "", phone: "" }),
  toCreateCase("bad phone and address", { phone: "", address: "" }),
  toCreateCase("bad address and rider", { address: "", riderId: "x" }),
  toCreateCase("bad rider and interval", { riderId: "x", deliveryIntervalDays: 0 }),
  toCreateCase("bad interval and duplicate flag", { deliveryIntervalDays: 0, allowDuplicateName: "x" }),
  toCreateCase("a bad body before a taken phone", { phone: TAKEN_PHONE, address: "" }),
  toCreateCase("a taken phone before a taken name", { ...TAKEN_NAME, phone: TAKEN_PHONE }),
  toCreateCase("a taken name before an unknown rider", { ...TAKEN_NAME, riderId: UNKNOWN_ID }),
  toCreateCase("a taken phone before an unknown rider", { phone: TAKEN_PHONE, riderId: UNKNOWN_ID }),

  ...CREATE_BAD_FIELDS.flatMap(([field, values]) => values.map(([name, value]) => toCreateCase(`${field} ${name}`, { [field]: value }))),
  toRawCreateCase("a body without a first name", { lastName: "Newcomer", phone: "0999-200-0001", address: "Purok 7" }),
  toRawCreateCase("a body without a last name", { firstName: "Paula", phone: "0999-200-0001", address: "Purok 7" }),
  toRawCreateCase("a body without a phone", { firstName: "Paula", lastName: "Newcomer", address: "Purok 7" }),
  toRawCreateCase("a body without an address", { firstName: "Paula", lastName: "Newcomer", phone: "0999-200-0001" }),
  toRawCreateCase("a list as the body", []),
  toRawCreateCase("a text as the body", "customer"),
  toRawCreateCase("a null body", null),
];

const ASSIGNED = toCustomerStatement({ n: 1, firstName: "Uma", lastName: "Parity", phone: "0999-100-1", riderId: RIDER_ID, interval: 7 });
const OTHER = toCustomerStatement({ n: 2, firstName: "Vera", lastName: "Other", phone: "0999-100-2", status: "pending" });
const CUSTOMERS = [ASSIGNED, OTHER];

const STORED_FIELDS: TJsonObject = { firstName: "Uma", lastName: "Parity", phone: "0999-100-1", address: "Purok 1", deliveryIntervalDays: 7 };

const toUpdateCase = (name: string, body: TJson, { id = toCustomerId(1), setup = [], ...options }: TCaseOptions & { id?: string | null } = {}) =>
  toCase(name, { id, body }, { ...options, setup: [...CUSTOMERS, ...setup] });

const LETTERED_ASSIGNED = [LETTERED_RIDER, toCustomerStatement({ n: 3, riderId: LETTERED_RIDER_ID, interval: 7 })];

const toReleaseCase = (name: string, { deliveredAt, now }: { deliveredAt?: string; now?: string }) =>
  toUpdateCase(name, { riderId: null }, { now, setup: deliveredAt ? [toDeliveryStatement({ n: 1, customer: 1, at: deliveredAt, type: "cash" })] : [] });

const DUE_TOMORROW = [toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-09T04:00:00Z", type: "cash" })];

const UPDATE_BAD_FIELDS: readonly (readonly [string, readonly (readonly [string, TJson])[]])[] = [
  ["firstName", [...BAD_TEXTS, ["of 256 characters", "a".repeat(256)]]],
  ["lastName", [...BAD_TEXTS, ["of 256 characters", "a".repeat(256)]]],
  ["phone", [...BAD_TEXTS, ["of 33 characters", "1".repeat(33)]]],
  ["address", BAD_TEXTS],
  [
    "riderId",
    [
      ["as a number", 5],
      ["as empty text", ""],
      ["as only spaces", "   "],
      ["that is not a uuid", "rider"],
      ["with one character too many", `${RIDER_ID}0`],
    ],
  ],
  [
    "deliveryIntervalDays",
    [
      ["as text", "7"],
      ["as null", null],
      ["as empty text", ""],
      ["as only spaces", "   "],
      ["of 0", 0],
      ["of 366", 366],
      ["with a fraction", 1.5],
    ],
  ],
];

const UPDATE_CASES = [
  toUpdateCase("only the first name", { firstName: "  Ursula " }),
  toUpdateCase("only the last name", { lastName: " Updated " }),
  toUpdateCase("only the phone", { phone: " 0999-300-1 " }),
  toUpdateCase("only the address", { address: " Purok 9 " }),
  toUpdateCase("only the rider", { riderId: SECOND_RIDER_ID }),
  toUpdateCase("only the interval", { deliveryIntervalDays: 30 }),
  toUpdateCase("every field at once", {
    firstName: "Ursula",
    lastName: "Updated",
    phone: "0999-300-1",
    address: "Purok 9",
    riderId: SECOND_RIDER_ID,
    deliveryIntervalDays: 30,
  }),
  toUpdateCase("an empty body changes nothing", {}),
  toUpdateCase("the stored values again keep the change time", { ...STORED_FIELDS, riderId: RIDER_ID }),
  toUpdateCase("the stored rider alone writes nothing", { riderId: RIDER_ID }),
  toUpdateCase("an id and a duplicate flag in the body are not read", { id: 5, allowDuplicateName: "no" }),
  toUpdateCase("an id in the body does not move the customer", { id: toCustomerId(2), firstName: "Ursula" }),
  toUpdateCase("a name that another customer has", { firstName: "Vera", lastName: "Other" }),
  toUpdateCase("a pending customer stays pending", { firstName: "Vida" }, { id: toCustomerId(2) }),
  toUpdateCase(
    "the answer has the balances of the customer",
    { address: "Purok 9" },
    {
      setup: [toDeliveryStatement({ n: 1, customer: 1, amount: 500, at: "2026-06-01T00:00:00Z" })],
    }
  ),
  toUpdateCase("a customer id in capitals", { firstName: "Ursula" }, { id: toCustomerId(1).toUpperCase() }),
  toUpdateCase("the own phone", { phone: "0999-100-1" }),
  toUpdateCase("the own phone with the id in capitals", { phone: "0999-100-1" }, { id: toCustomerId(1).toUpperCase() }),
  toUpdateCase("the phone of another customer", { phone: "0999-100-2" }),
  toUpdateCase("the phone of another customer after trimming", { phone: "  0999-100-2 " }),

  toUpdateCase("no rider to a rider", { riderId: RIDER_ID }, { id: toCustomerId(2) }),
  toUpdateCase("one rider to another", { riderId: SECOND_RIDER_ID }),
  toUpdateCase("a rider to no rider", { riderId: null }),
  toUpdateCase("no rider to no rider", { riderId: null }, { id: toCustomerId(2) }),
  toUpdateCase("the same rider in capitals", { riderId: LETTERED_RIDER_ID.toUpperCase() }, { id: toCustomerId(3), setup: LETTERED_ASSIGNED }),
  toUpdateCase("a new rider id in capitals", { riderId: LETTERED_RIDER_ID.toUpperCase() }, { setup: [LETTERED_RIDER] }),
  toUpdateCase("the same rider who is now inactive", { riderId: RIDER_ID }, { setup: [toInactive(RIDER_ID)] }),
  toUpdateCase("the same inactive rider with another field", { riderId: RIDER_ID, address: "Purok 9" }, { setup: [toInactive(RIDER_ID)] }),
  toUpdateCase("the same rider who may not drive any more", { riderId: RIDER_ID }, { setup: toRemoval(RIDER_ID, ["trips.drive"]) }),
  toUpdateCase("an inactive rider is cleared", { riderId: null }, { setup: [toInactive(RIDER_ID)] }),
  toUpdateCase("a new rider who is inactive", { riderId: SECOND_RIDER_ID }, { setup: [toInactive(SECOND_RIDER_ID)] }),
  toUpdateCase("a new rider without the drive permission", { riderId: SECOND_RIDER_ID }, { setup: toRemoval(SECOND_RIDER_ID, ["trips.drive"]) }),
  toUpdateCase("a new rider who got the drive permission", { riderId: WASHER_ID }, { setup: toGrant(WASHER_ID, ["trips.drive"]) }),
  toUpdateCase("an unknown rider", { riderId: UNKNOWN_ID }),
  toUpdateCase("an unknown rider in capitals", { riderId: LETTERED_RIDER_ID.toUpperCase() }),

  toReleaseCase("a release before the next due day is early", { deliveredAt: "2026-06-09T04:00:00Z" }),
  toReleaseCase("a release on the next due day", { deliveredAt: "2026-06-08T04:00:00Z" }),
  toReleaseCase("a release after the next due day", { deliveredAt: "2026-06-07T04:00:00Z" }),
  toReleaseCase("a release without a delivery", {}),
  toReleaseCase("a release on the due day that starts at midnight in Manila", { deliveredAt: "2026-06-09T04:00:00Z", now: MANILA_MIDNIGHT }),
  toReleaseCase("a release one millisecond before midnight in Manila", { deliveredAt: "2026-06-09T04:00:00Z", now: BEFORE_MANILA_MIDNIGHT }),
  toReleaseCase("a delivery just after midnight in Manila moves the due day", { deliveredAt: "2026-06-08T16:00:00Z" }),
  toReleaseCase("a delivery just before midnight in Manila does not", { deliveredAt: "2026-06-08T15:59:59.999Z" }),
  toUpdateCase(
    "a release without an interval",
    { riderId: null },
    {
      id: toCustomerId(3),
      setup: [toCustomerStatement({ n: 3, riderId: RIDER_ID }), toDeliveryStatement({ n: 1, customer: 3, at: "2026-06-09T04:00:00Z", type: "cash" })],
    }
  ),
  toUpdateCase("the old interval decides that a release is early", { riderId: null, deliveryIntervalDays: 1 }, { setup: DUE_TOMORROW }),
  toUpdateCase(
    "the new interval does not make a release early",
    { riderId: null, deliveryIntervalDays: 30 },
    {
      id: toCustomerId(3),
      setup: [
        toCustomerStatement({ n: 3, riderId: RIDER_ID, interval: 1 }),
        toDeliveryStatement({ n: 1, customer: 3, at: "2026-06-09T04:00:00Z", type: "cash" }),
      ],
    }
  ),

  toUpdateCase("bad phone and address", { phone: "", address: "" }),
  toUpdateCase("bad address and rider", { address: "", riderId: "x" }),
  toUpdateCase("bad rider and interval", { riderId: "x", deliveryIntervalDays: 0 }),
  toUpdateCase("a bad body before an unknown customer", { firstName: "" }, { id: UNKNOWN_CUSTOMER_ID }),
  toUpdateCase("an unknown customer before a taken phone", { phone: "0999-100-2" }, { id: UNKNOWN_CUSTOMER_ID }),
  toUpdateCase("an unknown customer before an unknown rider", { riderId: UNKNOWN_ID }, { id: UNKNOWN_CUSTOMER_ID }),
  toUpdateCase("a taken phone before an unknown rider", { phone: "0999-100-2", riderId: UNKNOWN_ID }),
  toUpdateCase("an unknown customer", { firstName: "Ursula" }, { id: UNKNOWN_CUSTOMER_ID }),
  toUpdateCase("an unknown customer id in capitals", { firstName: "Ursula" }, { id: UNKNOWN_CUSTOMER_ID.toUpperCase() }),
  toUpdateCase("a null customer id", { firstName: "Ursula" }, { id: null }),
  toUpdateCase("a null customer id with a bad body", { firstName: "" }, { id: null }),

  ...UPDATE_BAD_FIELDS.flatMap(([field, values]) => values.map(([name, value]) => toUpdateCase(`${field} ${name}`, { [field]: value }))),
  toUpdateCase("a list as the body", []),
  toUpdateCase("a text as the body", "customer"),
  toUpdateCase("a null body", null),

  ...toMemberAccessCases((name, options) => toUpdateCase(name, { firstName: "Ursula" }, options)),
];

const toIdCase = (name: string, id: string | null, { setup = [], ...options }: TCaseOptions = {}) =>
  toCase(name, { id }, { ...options, setup: [...CUSTOMERS, ...setup] });

const APPROVE_CASES = [
  toIdCase("a pending customer", toCustomerId(2)),
  toIdCase("an active customer again", toCustomerId(1)),
  toIdCase("a customer id in capitals", toCustomerId(2).toUpperCase()),
  toIdCase("an unknown customer", UNKNOWN_CUSTOMER_ID),
  toIdCase("an unknown customer id in capitals", UNKNOWN_CUSTOMER_ID.toUpperCase()),
  toIdCase("a null customer id", null),
  ...toMemberAccessCases((name, options) => toIdCase(name, toCustomerId(2), options)),
];

const toBodyCase = (name: string, body: TJson, { id = toCustomerId(1), setup = [], ...options }: TCaseOptions & { id?: string | null } = {}) =>
  toCase(name, { id, body }, { ...options, setup: [...CUSTOMERS, ...setup] });

const ENABLE: TJsonObject = { enabled: true, limitOverride: null };

const WITH_CREDIT = {
  id: toCustomerId(3),
  setup: [
    toCustomerStatement({ n: 3, isCreditEnabled: true, creditLimit: 900 }),
    toDeliveryStatement({ n: 1, customer: 3, amount: 5000, at: "2026-06-01T00:00:00Z" }),
  ],
};

const CREDIT_CASES = [
  toBodyCase("credit is switched on", ENABLE),
  toBodyCase("a limit of 0", { enabled: true, limitOverride: 0 }),
  toBodyCase("the highest limit", { enabled: true, limitOverride: MAX }),
  toBodyCase("one above the highest limit", { enabled: true, limitOverride: MAX + 1 }),
  toBodyCase("a limit of minus one", { enabled: true, limitOverride: -1 }),
  toBodyCase("a limit with a fraction", { enabled: true, limitOverride: 1.5 }),
  toBodyCase("a null limit clears the stored one", ENABLE, WITH_CREDIT),
  toBodyCase("a limit below the debt", { enabled: true, limitOverride: 100 }, WITH_CREDIT),
  toBodyCase("credit off with a debt keeps a sent limit", { enabled: false, limitOverride: 900 }, WITH_CREDIT),
  toBodyCase("credit off with a debt", { enabled: false, limitOverride: null }, WITH_CREDIT),
  toBodyCase("the stored credit values again", { enabled: true, limitOverride: 900 }, WITH_CREDIT),
  toBodyCase("a pending customer", ENABLE, { id: toCustomerId(2) }),
  toBodyCase("a customer id in capitals", ENABLE, { id: toCustomerId(1).toUpperCase() }),
  toBodyCase("an unknown customer", ENABLE, { id: UNKNOWN_CUSTOMER_ID }),
  toBodyCase("a null customer id", ENABLE, { id: null }),
  toBodyCase("a missing limit", { enabled: true }),
  toBodyCase("a missing switch", { limitOverride: null }),
  toBodyCase("a bad switch and a bad limit", { enabled: "x", limitOverride: "x" }),
  toBodyCase("a bad body before an unknown customer", { enabled: "x", limitOverride: null }, { id: UNKNOWN_CUSTOMER_ID }),
  ...BAD_TEXTS.map(([name, value]) => toBodyCase(`enabled ${name}`, { enabled: value, limitOverride: null })),
  toBodyCase("enabled as text", { enabled: "true", limitOverride: null }),
  toBodyCase("limitOverride as text", { enabled: true, limitOverride: "5" }),
  toBodyCase("limitOverride as empty text", { enabled: true, limitOverride: "" }),
  toBodyCase("limitOverride as only spaces", { enabled: true, limitOverride: "   " }),
  toBodyCase("limitOverride as a switch", { enabled: true, limitOverride: true }),
  toBodyCase("a list as the body", []),
  toBodyCase("a null body", null),
  ...toMemberAccessCases((name, options) => toBodyCase(name, ENABLE, options)),
];

const WAIVE: TJsonObject = { waived: true };

const WAIVED = { id: toCustomerId(3), setup: [toCustomerStatement({ n: 3, isDepositWaived: true })] };

const WAIVER_CASES = [
  toBodyCase("the deposit is waived", WAIVE),
  toBodyCase("the waiver is removed", { waived: false }, WAIVED),
  toBodyCase("the same waiver again", WAIVE, WAIVED),
  toBodyCase("a customer id in capitals", WAIVE, { id: toCustomerId(1).toUpperCase() }),
  toBodyCase("an unknown customer", WAIVE, { id: UNKNOWN_CUSTOMER_ID }),
  toBodyCase("a null customer id", WAIVE, { id: null }),
  toBodyCase("a missing waiver", {}),
  toBodyCase("a bad body before an unknown customer", { waived: "x" }, { id: UNKNOWN_CUSTOMER_ID }),
  ...BAD_TEXTS.map(([name, value]) => toBodyCase(`waived ${name}`, { waived: value })),
  toBodyCase("waived as text", { waived: "true" }),
  toBodyCase("a list as the body", []),
  toBodyCase("a null body", null),
  ...toMemberAccessCases((name, options) => toBodyCase(name, WAIVE, options)),
];

const toCall = (fn: string, args: TJsonObject): TRaceCall => ({ fn, args, now: NOW, ...AS_OWNER });

const toCreateCall = (changes: TJsonObject = {}) => toCall("create_customer", { body: { ...NEW_BODY, ...changes } });

const toUpdateCall = (body: TJsonObject, customer = 1) => toCall("update_customer", { id: toCustomerId(customer), body });

const toApproveCall = (customer: number) => toCall("approve_customer", { id: toCustomerId(customer) });

const toCreditCall = (limitOverride: number) => toCall("set_customer_credit", { id: toCustomerId(1), body: { enabled: true, limitOverride } });

const toWaiverCall = (waived: boolean) => toCall("set_customer_deposit_waiver", { id: toCustomerId(1), body: { waived } });

const TYPE_CALL = toCall("set_customer_type", { customer_id: toCustomerId(1), body: { customerType: "wholesale" } });

const DUE_LATER = [
  toCustomerStatement({ n: 3, riderId: RIDER_ID, interval: 30 }),
  toDeliveryStatement({ n: 1, customer: 3, at: "2026-06-01T04:00:00Z", type: "cash" }),
];

export const customerChangeCases: TCasesByFunction = {
  create_customer: {
    ...rpcContract.create_customer,
    cases: CREATE_CASES,
    races: [
      { name: "two creates with one phone", first: toCreateCall(), second: toCreateCall({ firstName: "Pilar" }) },
      { name: "two creates with one name", first: toCreateCall(), second: toCreateCall({ phone: "0999-200-0002" }) },
      {
        name: "a create and then an update to the same phone",
        setup: CUSTOMERS,
        first: toCreateCall(),
        second: toUpdateCall({ phone: "0999-200-0001" }),
      },
    ],
  },
  update_customer: {
    ...rpcContract.update_customer,
    cases: UPDATE_CASES,
    races: [
      {
        name: "two customers take one phone",
        setup: CUSTOMERS,
        first: toUpdateCall({ phone: "0999-300-1" }),
        second: toUpdateCall({ phone: "0999-300-1" }, 2),
      },
      {
        name: "two new riders",
        setup: [...CUSTOMERS, LETTERED_RIDER],
        first: toUpdateCall({ riderId: SECOND_RIDER_ID }, 2),
        second: toUpdateCall({ riderId: LETTERED_RIDER_ID }, 2),
      },
      {
        name: "the interval changes before the rider is cleared",
        setup: DUE_LATER,
        first: toUpdateCall({ deliveryIntervalDays: 1 }, 3),
        second: toUpdateCall({ riderId: null }, 3),
      },
      { name: "the rider is cleared twice", setup: CUSTOMERS, first: toUpdateCall({ riderId: null }), second: toUpdateCall({ riderId: null }) },
      { name: "the audience is set before an update", setup: CUSTOMERS, first: TYPE_CALL, second: toUpdateCall({ address: "Purok 9" }) },
      {
        name: "another customer does not wait",
        setup: CUSTOMERS,
        first: toUpdateCall({ address: "Purok 9" }),
        second: toUpdateCall({ address: "Purok 8" }, 2),
      },
    ],
  },
  approve_customer: {
    ...rpcContract.approve_customer,
    cases: APPROVE_CASES,
    races: [
      {
        name: "the address is changed before the approval",
        setup: CUSTOMERS,
        first: toUpdateCall({ address: "Purok 9" }, 2),
        second: toApproveCall(2),
      },
      { name: "two approvals", setup: CUSTOMERS, first: toApproveCall(2), second: toApproveCall(2) },
    ],
  },
  set_customer_credit: {
    ...rpcContract.set_customer_credit,
    cases: CREDIT_CASES,
    races: [
      { name: "two credit limits", setup: CUSTOMERS, first: toCreditCall(100), second: toCreditCall(200) },
      { name: "the credit is set before the waiver", setup: CUSTOMERS, first: toCreditCall(100), second: toWaiverCall(true) },
    ],
  },
  set_customer_deposit_waiver: {
    ...rpcContract.set_customer_deposit_waiver,
    cases: WAIVER_CASES,
    races: [{ name: "waived and then not", setup: CUSTOMERS, first: toWaiverCall(true), second: toWaiverCall(false) }],
  },
};
