import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { listDeposits } from "../domain/deposit/listDeposits.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const depositRpc = {
  list_deposits: defineRpc(rpcContract.list_deposits, {
    access: { kind: "anyOf", permissions: ["receivables.view"] },
    handle: listDeposits,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
