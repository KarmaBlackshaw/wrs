import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_consumables", ["inventory.view", "inventory.stock", "expenses.view", "expenses.record", "reports.view"]],
  ["create_consumable", ["inventory.manage"]],
  ["update_consumable", ["inventory.manage"]],
  ["put_consumable_usages", ["inventory.manage"]],
  ["list_stock_entries", ["inventory.view"]],
  ["create_stock_entry", ["inventory.manage", "inventory.stock"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
