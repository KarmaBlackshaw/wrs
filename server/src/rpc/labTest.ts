import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createLabTest } from "../domain/labTest/createLabTest.ts";
import { listLabTests } from "../domain/labTest/listLabTests.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const labTestRpc = {
  list_lab_tests: defineRpc(rpcContract.list_lab_tests, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listLabTests,
  }),
  create_lab_test: defineRpc(rpcContract.create_lab_test, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createLabTest,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
