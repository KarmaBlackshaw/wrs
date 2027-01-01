import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_customer_ownerships", ["sales.customers_view"]],
  ["release_customer", ["sales.customers_manage"]],
  ["preview_distribution", ["sales.customers_manage"]],
  ["commit_distribution", ["sales.customers_manage"]],
  ["create_waiver_request", ["sales.counter"]],
  ["approve_waiver_request", ["sales.customers_manage"]],
  ["reject_waiver_request", ["sales.customers_manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
