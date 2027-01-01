import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_water_readings", ["inventory.view", "inventory.logs"]],
  ["create_water_reading", ["inventory.manage", "inventory.logs"]],
  ["list_lab_tests", ["inventory.view"]],
  ["create_lab_test", ["inventory.manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
