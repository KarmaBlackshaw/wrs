import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_meter_readings", ["inventory.view", "inventory.logs"]],
  ["create_meter_reading", ["inventory.manage", "inventory.logs"]],
  ["list_maintenance", ["inventory.view"]],
  ["create_maintenance_log", ["inventory.manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
