import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["update_expense", ["expenses.manage"]],
  ["delete_expense", ["expenses.manage"]],
  ["list_expenses", ["expenses.view"]],
  ["list_expense_categories", ["expenses.view", "expenses.record"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});

it("create_expense allows either permission and checks the workspace in the handler", () => {
  expect(rpcRegistry.create_expense.access).toEqual({
    kind: "anyOf",
    permissions: ["expenses.manage", "expenses.record"],
    inHandler: "outside the cashier workspace it needs expenses.manage",
  });
});
