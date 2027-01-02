import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { listDeliveries } from "../domain/delivery/listDeliveries.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const deliveryRpc = {
  list_deliveries: defineRpc(rpcContract.list_deliveries, {
    access: { kind: "anyOf", permissions: ["trips.view", "trips.dispatch", "trips.drive"] },
    handle: listDeliveries,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
