import type { TErrorEnvelope } from "@wrs/contract/common";
import type { TCustomer } from "@wrs/contract/customer";
import { creditBlock } from "@wrs/contract/rules/creditBlock";

const MESSAGES = {
  "credit.not_enabled": "Credit is not enabled for this customer.",
  "credit.over_limit": "This would put the customer over their credit limit.",
  "setting.not_set": "The default credit limit is not set.",
};

type TCreditAccount = Pick<TCustomer, "id" | "creditEnabled" | "creditBalance" | "creditLimit">;

export const creditViolation = (customer: TCreditAccount, amount: number): TErrorEnvelope | undefined => {
  const code = creditBlock(customer, amount);

  if (!code) {
    return undefined;
  }

  const { id, creditBalance, creditLimit } = customer;

  return { code, message: MESSAGES[code], details: { customerId: id, amount, creditBalance, creditLimit } };
};
