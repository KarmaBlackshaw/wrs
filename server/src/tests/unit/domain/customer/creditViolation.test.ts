import { expect, it } from "vitest";
import { creditViolation } from "../../../../domain/customer/creditViolation.ts";

const ACCOUNT = { id: "7a1e0c52-0b0d-4c1e-9d3a-5f0000000001", creditEnabled: true, creditBalance: 0, creditLimit: 1000 };
const OVER = { code: "credit.over_limit", message: "This would put the customer over their credit limit." };

it.each([
  { name: "exactly at the limit", account: {}, amount: 1000 },
  { name: "the last centavo beside a balance", account: { creditBalance: 999 }, amount: 1 },
  { name: "a balance below 0 that makes room", account: { creditBalance: -500 }, amount: 1500 },
  { name: "nothing bought at limit 0", account: { creditLimit: 0 }, amount: 0 },
])("allows $name", ({ account, amount }) => {
  expect(creditViolation({ ...ACCOUNT, ...account }, amount)).toBeUndefined();
});

it.each([
  { name: "one centavo over the limit", account: {}, amount: 1001, error: OVER },
  { name: "one centavo over beside a balance", account: { creditBalance: 999 }, amount: 2, error: OVER },
  { name: "one centavo over beside a balance below 0", account: { creditBalance: -500 }, amount: 1501, error: OVER },
  { name: "limit 0", account: { creditLimit: 0 }, amount: 1, error: OVER },
  {
    name: "no limit at all",
    account: { creditLimit: null },
    amount: 1,
    error: { code: "setting.not_set", message: "The default credit limit is not set." },
  },
  {
    name: "credit that is off, before the missing limit",
    account: { creditEnabled: false, creditLimit: null },
    amount: 1,
    error: { code: "credit.not_enabled", message: "Credit is not enabled for this customer." },
  },
])("refuses $name", ({ account, amount, error }) => {
  const customer = { ...ACCOUNT, ...account };
  const { id, creditBalance, creditLimit } = customer;

  expect(creditViolation(customer, amount)).toEqual({ ...error, details: { customerId: id, amount, creditBalance, creditLimit } });
});
