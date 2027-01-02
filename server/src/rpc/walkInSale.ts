import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createWalkInSale } from "../domain/walkInSale/createWalkInSale.ts";
import { quoteWalkInSale } from "../domain/walkInSale/quoteWalkInSale.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const walkInSaleRpc = {
  quote_walk_in_sale: defineRpc(rpcContract.quote_walk_in_sale, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: quoteWalkInSale,
  }),
  create_walk_in_sale: defineRpc(rpcContract.create_walk_in_sale, {
    access: { kind: "anyOf", permissions: ["sales.counter"] },
    handle: createWalkInSale,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
