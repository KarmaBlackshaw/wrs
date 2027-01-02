import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["list_trips", ["trips.view", "trips.dispatch", "trips.drive"]],
  ["get_trip", ["trips.view", "trips.dispatch", "trips.drive"]],
  ["list_deliveries", ["trips.view", "trips.dispatch", "trips.drive"]],
  ["load_out_trip", ["trips.dispatch"]],
  ["receive_trip", ["trips.dispatch"]],
  ["reconcile_trip", ["trips.manage", "trips.dispatch"]],
  ["create_shortage", ["trips.manage", "trips.dispatch"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
