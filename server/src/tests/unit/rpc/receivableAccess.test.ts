import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["create_payment", ["receivables.collect"]],
  ["record_receivable_payment", ["receivables.manage"]],
  ["create_credit_adjustment", ["receivables.manage"]],
  ["list_payments", ["receivables.view"]],
  ["list_receivables", ["receivables.view"]],
  ["get_customer_ledger", ["receivables.view"]],
  ["get_customer_statement", ["receivables.view"]],
  ["get_credit_aging", ["receivables.view"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
