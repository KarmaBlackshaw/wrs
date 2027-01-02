import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createShortage } from "../domain/shortage/createShortage.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const shortageRpc = {
  create_shortage: defineRpc(rpcContract.create_shortage, {
    access: { kind: "anyOf", permissions: ["trips.manage", "trips.dispatch"] },
    handle: createShortage,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
