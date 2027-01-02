import { rpcContract } from "@wrs/contract/rpc/index";
import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each([
  ["create_void", ["sales.manage", "sales.counter"]],
  ["approve_void", ["sales.manage"]],
  ["reject_void", ["sales.manage"]],
] as const)("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});

it("create_void drops a request from the client to skip the approval limit", () => {
  const body = { refType: "walk_in_sale", refId: "7f1d1a52-6c0b-4a6e-9d1e-2f3a4b5c6d7e", reason: "Wrong product" };

  const args = rpcContract.create_void.args.parse({ body: { ...body, isThresholdBypassed: true } });

  expect(args).toEqual({ body });
});
