import type { TJson, TWrittenCase } from "../../types.ts";
import { BAD_BODIES } from "./badBodies.ts";
import { EVERY_MONEY_SOURCE } from "./everyMoneySource.ts";
import { OWED_SHELF } from "./owedShelf.ts";
import { toCustomerId } from "./toCustomerId.ts";
import { toDeliveryStatement } from "./toDeliveryStatement.ts";
import { toPaymentBody } from "./toPaymentBody.ts";
import { toPaymentId } from "./toPaymentId.ts";
import { toPaymentStatement } from "./toPaymentStatement.ts";
import { toWithoutKey } from "./toWithoutKey.ts";

type TPaymentWriteOptions = { toCase: (name: string, body: TJson, setup: readonly string[]) => TWrittenCase };

const BALANCE_OF_EVERY_SOURCE = 3645;

const LARGE_DEBT = [1, 2].map((n) => toDeliveryStatement({ n, customer: 1, at: "2026-06-10T01:00:00.000Z", amount: 2_000_000_000 }));

const FIELD_VALUES: readonly (readonly [string, string, TJson])[] = [
  ["id", "a null id", null],
  ["id", "a number as the id", 5],
  ["id", "an id that is no uuid", "payment"],
  ["customerId", "a null customer id", null],
  ["customerId", "a number as the customer id", 5],
  ["customerId", "a customer id that is no uuid", "customer"],
  ["amount", "a null amount", null],
  ["amount", "an amount of zero", 0],
  ["amount", "a negative amount", -1],
  ["amount", "an amount with a fraction", 1.5],
  ["amount", "an amount as text", "400"],
  ["amount", "an amount above the limit", 2_147_483_648],
  ["method", "a null method", null],
  ["method", "an unknown method", "card"],
  ["method", "a method in capitals", "Cash"],
  ["method", "a number as the method", 1],
];

export const toPaymentWriteCases = ({ toCase }: TPaymentWriteOptions): TWrittenCase[] => {
  const toOwed = (name: string, body: TJson, setup: readonly string[] = []) => toCase(name, body, [...OWED_SHELF, ...setup]);
  const paidFirst = (amount: number, isVoided = false) => toPaymentStatement({ n: 1, amount, isVoided });

  return [
    toOwed("a part of the balance", toPaymentBody()),
    toOwed("the whole balance by e-wallet", toPaymentBody({ amount: 1000, method: "e_wallet" })),
    toOwed("one more than the customer owes", toPaymentBody({ amount: 1001 })),
    toCase("a customer who owes nothing", toPaymentBody({ amount: 1 }), []),
    toCase("a customer who owes less than nothing", toPaymentBody({ amount: 1 }), [paidFirst(300)]),
    toOwed("with an id", toPaymentBody({ id: toPaymentId(50) })),
    toOwed("with the ids in capitals", toPaymentBody({ id: toPaymentId(50).toUpperCase(), customerId: toCustomerId(1).toUpperCase() })),
    toOwed("over the balance with the customer id in capitals", toPaymentBody({ customerId: toCustomerId(1).toUpperCase(), amount: 1001 })),
    toOwed("an id that is used", toPaymentBody({ id: toPaymentId(1) }), [paidFirst(100)]),
    toOwed("the id of a voided payment", toPaymentBody({ id: toPaymentId(1) }), [paidFirst(100, true)]),
    toOwed("the id of a payment of another customer", toPaymentBody({ id: toPaymentId(1) }), [toPaymentStatement({ n: 1, customer: 2, amount: 100 })]),
    toOwed("a used id when the rest is too small", toPaymentBody({ id: toPaymentId(1), amount: 600 }), [paidFirst(600)]),
    toOwed("the same amount after a first payment", toPaymentBody({ amount: 600 }), [paidFirst(600)]),
    toCase("the largest amount of a balance above the integer limit", toPaymentBody({ amount: 2_147_483_647 }), LARGE_DEBT),
    toOwed("the largest amount for a small balance", toPaymentBody({ amount: 2_147_483_647 })),
    toCase("the whole balance of every source", toPaymentBody({ amount: BALANCE_OF_EVERY_SOURCE }), EVERY_MONEY_SOURCE),
    toCase("one more than the balance of every source", toPaymentBody({ amount: BALANCE_OF_EVERY_SOURCE + 1 }), EVERY_MONEY_SOURCE),
    toCase("a charge dated after now counts", toPaymentBody(), [toDeliveryStatement({ n: 1, customer: 1, at: "2026-07-01T00:00:00.000Z", amount: 400 })]),
    toOwed("an unknown customer", toPaymentBody({ customerId: toCustomerId(999) })),
    ...BAD_BODIES.map(([name, body]) => toOwed(name, body)),
    ...FIELD_VALUES.map(([key, name, value]) => toOwed(name, toPaymentBody({ [key]: value }))),
    ...["customerId", "amount", "method"].map((key) => toOwed(`a body without ${key}`, toWithoutKey(toPaymentBody(), key))),
    toOwed("a bad id and a bad customer id", toPaymentBody({ id: "payment", customerId: "customer" })),
    toOwed("a bad customer id and a bad amount", toPaymentBody({ customerId: "customer", amount: 0 })),
    toOwed("a bad amount and a bad method", toPaymentBody({ amount: 0, method: "card" })),
    toOwed("a bad amount and an unknown customer", toPaymentBody({ customerId: toCustomerId(999), amount: 0 })),
  ];
};
