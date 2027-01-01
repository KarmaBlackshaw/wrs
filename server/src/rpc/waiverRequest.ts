import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { approveWaiverRequest } from "../domain/waiverRequest/approveWaiverRequest.ts";
import { createWaiverRequest } from "../domain/waiverRequest/createWaiverRequest.ts";
import { rejectWaiverRequest } from "../domain/waiverRequest/rejectWaiverRequest.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const waiverRequestRpc = {
  create_waiver_request: defineRpc(rpcContract.create_waiver_request, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: createWaiverRequest,
  }),
  approve_waiver_request: defineRpc(rpcContract.approve_waiver_request, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: approveWaiverRequest,
  }),
  reject_waiver_request: defineRpc(rpcContract.reject_waiver_request, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: rejectWaiverRequest,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
