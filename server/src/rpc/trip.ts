import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getTrip } from "../domain/trip/getTrip.ts";
import { listTrips } from "../domain/trip/listTrips.ts";
import { loadOutTrip } from "../domain/trip/loadOutTrip.ts";
import { receiveTrip } from "../domain/trip/receiveTrip.ts";
import { reconcileTrip } from "../domain/trip/reconcileTrip.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const tripRpc = {
  list_trips: defineRpc(rpcContract.list_trips, {
    access: { kind: "anyOf", permissions: ["trips.view", "trips.dispatch", "trips.drive"] },
    handle: listTrips,
  }),
  get_trip: defineRpc(rpcContract.get_trip, {
    access: { kind: "anyOf", permissions: ["trips.view", "trips.dispatch", "trips.drive"] },
    handle: getTrip,
  }),
  load_out_trip: defineRpc(rpcContract.load_out_trip, {
    access: { kind: "anyOf", permissions: ["trips.dispatch"] },
    handle: loadOutTrip,
  }),
  receive_trip: defineRpc(rpcContract.receive_trip, {
    access: { kind: "anyOf", permissions: ["trips.dispatch"] },
    handle: receiveTrip,
  }),
  reconcile_trip: defineRpc(rpcContract.reconcile_trip, {
    access: { kind: "anyOf", permissions: ["trips.manage", "trips.dispatch"] },
    handle: reconcileTrip,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
