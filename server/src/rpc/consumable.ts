import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createConsumable } from "../domain/consumable/createConsumable.ts";
import { listConsumables } from "../domain/consumable/listConsumables.ts";
import { putConsumableUsages } from "../domain/consumable/putConsumableUsages.ts";
import { updateConsumable } from "../domain/consumable/updateConsumable.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const consumableRpc = {
  list_consumables: defineRpc(rpcContract.list_consumables, {
    access: { kind: "anyOf", permissions: ["inventory.view", "inventory.stock", "expenses.view", "expenses.record", "reports.view"] },
    handle: listConsumables,
  }),
  create_consumable: defineRpc(rpcContract.create_consumable, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createConsumable,
  }),
  update_consumable: defineRpc(rpcContract.update_consumable, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: updateConsumable,
  }),
  put_consumable_usages: defineRpc(rpcContract.put_consumable_usages, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: putConsumableUsages,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
