import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction, TWrittenCase } from "../types.ts";
import { AGING_LIMITS } from "./support/agingLimits.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { COUNTER_NOW } from "./support/counterNow.ts";
import { RIDER_ID } from "./support/employeeIds.ts";
import { EVERY_MONEY_SOURCE } from "./support/everyMoneySource.ts";
import { BEFORE_MANILA_MIDNIGHT, MANILA_MIDNIGHT } from "./support/manilaMidnight.ts";
import { MONEY_SHELF } from "./support/moneyShelf.ts";
import { toAdjustmentStatement } from "./support/toAdjustmentStatement.ts";
import { toContainerMovementStatement } from "./support/toContainerMovementStatement.ts";
import { toCustomerId } from "./support/toCustomerId.ts";
import { toCustomerStatement } from "./support/toCustomerStatement.ts";
import { toDeliveryStatement } from "./support/toDeliveryStatement.ts";
import { toDepositEntryStatement } from "./support/toDepositEntryStatement.ts";
import { toPaymentStatement } from "./support/toPaymentStatement.ts";
import { toPermissionAccessCases } from "./support/toPermissionAccessCases.ts";

type TCaseOptions = { setup?: readonly string[]; actor?: { actorId: string; workspace: string }; now?: string };

const toAgingCase = (name: string, { setup = [], actor = AS_OWNER, now = COUNTER_NOW }: TCaseOptions = {}): TWrittenCase => ({
  name,
  args: {},
  setup: [...MONEY_SHELF, ...setup],
  now,
  ...actor,
});

const toCharge = (n: number, customer: number, at: string, amount = 100) => toDeliveryStatement({ n, customer, at, amount });

const LAST_NAMES = ["Zamora", "Ñuñez", "abella", "Nunez", "Ábalos", "Abad"];

const SAME_DAY = LAST_NAMES.flatMap((lastName, index) => [
  toCustomerStatement({ n: index + 11, lastName }),
  toCharge(index + 11, index + 11, `2026-06-10T0${index}:00:00.000Z`),
]);

const SAME_NAMES = [14, 12, 13, 11].flatMap((n) => [
  toCustomerStatement({ n, firstName: "Ana", lastName: "Reyes" }),
  toCharge(n, n, "2026-06-10T00:00:00.000Z"),
]);

const FIRST_NAMES = ["Zoe", "Ñora", "Nora", "ana"].flatMap((firstName, index) => [
  toCustomerStatement({ n: index + 11, firstName, lastName: "Reyes" }),
  toCharge(index + 11, index + 11, "2026-06-10T00:00:00.000Z"),
]);

const DAY_BEFORE_NAME = [
  toCustomerStatement({ n: 11, lastName: "Abad" }),
  toCustomerStatement({ n: 12, lastName: "Zamora" }),
  toCharge(11, 11, "2026-06-11T00:00:00.000Z"),
  toCharge(12, 12, "2026-06-10T00:00:00.000Z"),
];

const SEVERAL_BUCKETS = [
  toCharge(1, 1, "2026-05-01T00:00:00.000Z", 1000),
  toCharge(2, 1, "2026-06-01T00:00:00.000Z", 200),
  toCharge(3, 1, "2026-06-14T00:00:00.000Z", 30),
  toCharge(4, 2, "2026-06-14T00:00:00.000Z", 4),
];

const OLDEST_PAID = [...SEVERAL_BUCKETS, toPaymentStatement({ n: 1, amount: 1000, at: "2026-06-14T01:00:00.000Z" })];

const NOBODY_OWES = [
  toCharge(1, 1, "2026-06-10T00:00:00.000Z", 500),
  toPaymentStatement({ n: 1, amount: 500 }),
  toPaymentStatement({ n: 2, customer: 2, amount: 300 }),
];

const RICH_CUSTOMER = [
  toCustomerStatement({ n: 11, riderId: RIDER_ID, interval: 3, isCreditEnabled: true, creditLimit: 900, status: "pending" }),
  toCharge(11, 11, "2026-06-01T00:00:00.000Z", 700),
  toDepositEntryStatement({ n: 1, customer: 11, amount: 5000 }),
  toContainerMovementStatement({ n: 1, customer: 11, qty: 5 }),
];

const LARGE = [
  ...[1, 2].map((n) => toCharge(n, 1, "2026-06-10T00:00:00.000Z", 2_000_000_000)),
  toCharge(3, 2, "2026-06-10T00:00:00.000Z", 2_000_000_000),
  ...[1, 2].map((n) => toDepositEntryStatement({ n, customer: 1, amount: 2_000_000_000 })),
];

const AGING_CASES = [
  toAgingCase("nobody owes"),
  toAgingCase("a paid and an overpaid customer are left out", { setup: NOBODY_OWES }),
  toAgingCase("every source of a balance", { setup: EVERY_MONEY_SOURCE }),
  toAgingCase("each bucket at its limits", { setup: AGING_LIMITS }),
  toAgingCase("each bucket when today starts in Manila", { setup: AGING_LIMITS, now: MANILA_MIDNIGHT }),
  toAgingCase("each bucket just before today starts in Manila", { setup: AGING_LIMITS, now: BEFORE_MANILA_MIDNIGHT }),
  toAgingCase("the whole balance is in the bucket of the oldest charge", { setup: SEVERAL_BUCKETS }),
  toAgingCase("a paid oldest charge moves the customer", { setup: OLDEST_PAID }),
  toAgingCase("a raising adjustment is the oldest charge", {
    setup: [toAdjustmentStatement({ n: 1, amount: 50, at: "2026-05-01T00:00:00.000Z" }), toCharge(1, 1, "2026-06-14T00:00:00.000Z", 30)],
  }),
  toAgingCase("names with accents of one day", { setup: SAME_DAY }),
  toAgingCase("first names with accents under one last name", { setup: FIRST_NAMES }),
  toAgingCase("equal names by id", { setup: SAME_NAMES }),
  toAgingCase("the oldest day comes before the name", { setup: DAY_BEFORE_NAME }),
  toAgingCase("a pending customer with a rider, containers and a deposit", { setup: RICH_CUSTOMER }),
  toAgingCase("a limit from the setting and one of the customer", {
    setup: [...SEVERAL_BUCKETS, `update public.customers set credit_limit = 123 where id = '${toCustomerId(2)}'`],
  }),
  toAgingCase("sums above the integer limit", { setup: LARGE }),
  ...toPermissionAccessCases({
    permissions: ["receivables.view"],
    call: (name, { actor, setup = [] }) => toAgingCase(name, { actor, setup: [...SEVERAL_BUCKETS, ...setup] }),
  }),
];

export const creditAgingCases: TCasesByFunction = {
  get_credit_aging: { ...rpcContract.get_credit_aging, cases: AGING_CASES, races: [] },
};
