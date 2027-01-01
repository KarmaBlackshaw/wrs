import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createStockEntry } from "../domain/stock/createStockEntry.ts";
import { listStockEntries } from "../domain/stock/listStockEntries.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const stockEntryRpc = {
  list_stock_entries: defineRpc(rpcContract.list_stock_entries, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listStockEntries,
  }),
  create_stock_entry: defineRpc(rpcContract.create_stock_entry, {
    access: { kind: "anyOf", permissions: ["inventory.manage", "inventory.stock"] },
    handle: createStockEntry,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
