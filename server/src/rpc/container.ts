import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createCounts } from "../domain/container/createCounts.ts";
import { createMovement } from "../domain/container/createMovement.ts";
import { listCounts } from "../domain/container/listCounts.ts";
import { listHoldings } from "../domain/container/listHoldings.ts";
import { listMovements } from "../domain/container/listMovements.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const containerRpc = {
  list_holdings: defineRpc(rpcContract.list_holdings, {
    access: {
      kind: "anyOf",
      permissions: ["inventory.view", "inventory.stock", "trips.dispatch"],
      inHandler: "Without inventory.view only station holdings can be asked for.",
    },
    handle: listHoldings,
  }),
  list_movements: defineRpc(rpcContract.list_movements, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listMovements,
  }),
  create_movement: defineRpc(rpcContract.create_movement, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createMovement,
  }),
  list_counts: defineRpc(rpcContract.list_counts, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listCounts,
  }),
  create_counts: defineRpc(rpcContract.create_counts, {
    access: { kind: "anyOf", permissions: ["inventory.stock"] },
    handle: createCounts,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
