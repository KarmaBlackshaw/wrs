import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createPayment } from "../domain/payment/createPayment.ts";
import { listPayments } from "../domain/payment/listPayments.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const paymentRpc = {
  create_payment: defineRpc(rpcContract.create_payment, {
    access: { kind: "anyOf", permissions: ["receivables.collect"] },
    handle: createPayment,
  }),
  list_payments: defineRpc(rpcContract.list_payments, {
    access: { kind: "anyOf", permissions: ["receivables.view"] },
    handle: listPayments,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
