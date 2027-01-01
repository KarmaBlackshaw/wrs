import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_loans", ["payroll.view"]],
  ["reject_loan", ["payroll.manage"]],
  ["release_loan", ["payroll.manage"]],
  ["create_absence", ["payroll.manage"]],
  ["preview_absence", ["payroll.manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});

it.each(["request_loan", "get_loan_schedule"] as const)("%s is open to every active employee", (fn) => {
  expect(rpcRegistry[fn].access).toMatchObject({ kind: "activeEmployee" });
});
