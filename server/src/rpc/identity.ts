import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getMe } from "../domain/identity/getMe.ts";
import { getOfflineFunctions } from "../domain/identity/getOfflineFunctions.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const identityRpc = {
  get_me: defineRpc(rpcContract.get_me, {
    access: { kind: "signedIn", reason: "getMe answers an inactive employee with auth.inactive, not with the expired session." },
    handle: getMe,
  }),
  get_offline_functions: defineRpc(rpcContract.get_offline_functions, {
    access: { kind: "workspace", reason: "Every workspace loads the offline list." },
    handle: getOfflineFunctions,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
