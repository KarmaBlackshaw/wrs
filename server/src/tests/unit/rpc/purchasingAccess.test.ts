import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_suppliers", ["inventory.view"]],
  ["list_supplier_options", ["inventory.view"]],
  ["create_supplier", ["inventory.manage"]],
  ["update_supplier", ["inventory.manage"]],
  ["list_purchase_orders", ["inventory.view"]],
  ["get_purchase_order", ["inventory.view"]],
  ["create_purchase_order", ["inventory.manage"]],
  ["update_purchase_order", ["inventory.manage"]],
  ["send_purchase_order", ["inventory.manage"]],
  ["cancel_purchase_order", ["inventory.manage"]],
  ["close_purchase_order", ["inventory.manage"]],
  ["receive_purchase_order", ["inventory.manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
