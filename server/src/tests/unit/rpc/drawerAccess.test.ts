import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["open_drawer", ["sales.counter"]],
  ["close_drawer", ["sales.counter"]],
  ["get_current_drawer", ["sales.counter"]],
  ["list_drawer_sessions", ["sales.view"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});
