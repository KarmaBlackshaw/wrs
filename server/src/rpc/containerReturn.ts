import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { commitContainerReturn } from "../domain/containerReturn/commitContainerReturn.ts";
import { quoteContainerReturn } from "../domain/containerReturn/quoteContainerReturn.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const containerReturnRpc = {
  quote_container_return: defineRpc(rpcContract.quote_container_return, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: quoteContainerReturn,
  }),
  commit_container_return: defineRpc(rpcContract.commit_container_return, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: commitContainerReturn,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
