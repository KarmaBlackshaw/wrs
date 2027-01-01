import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { listSales } from "../domain/sale/listSales.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const saleRpc = {
  list_sales: defineRpc(rpcContract.list_sales, {
    access: { kind: "anyOf", permissions: ["sales.view", "reports.view"] },
    handle: listSales,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
