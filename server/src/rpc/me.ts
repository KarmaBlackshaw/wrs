import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getMeSummary } from "../domain/me/getMeSummary.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const meRpc = {
  get_me_summary: defineRpc(rpcContract.get_me_summary, {
    access: { kind: "activeEmployee", reason: "Every employee reads their own summary; getMeSummary filters on the actor." },
    handle: getMeSummary,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
