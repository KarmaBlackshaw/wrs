import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { applyVoid } from "../domain/void/applyVoid.ts";
import { rejectVoid } from "../domain/void/rejectVoid.ts";
import { requestVoid } from "../domain/void/requestVoid.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const voidRpc = {
  create_void: defineRpc(rpcContract.create_void, {
    access: { kind: "anyOf", permissions: ["sales.manage", "sales.counter"] },
    handle: (ctx, { body }) => requestVoid(ctx, body),
  }),
  approve_void: defineRpc(rpcContract.approve_void, {
    access: { kind: "anyOf", permissions: ["sales.manage"] },
    handle: applyVoid,
  }),
  reject_void: defineRpc(rpcContract.reject_void, {
    access: { kind: "anyOf", permissions: ["sales.manage"] },
    handle: rejectVoid,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
