import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createCreditAdjustment } from "../domain/receivable/createCreditAdjustment.ts";
import { getCustomerLedger } from "../domain/receivable/getCustomerLedger.ts";
import { getCustomerStatement } from "../domain/receivable/getCustomerStatement.ts";
import { listReceivables } from "../domain/receivable/listReceivables.ts";
import { recordReceivablePayment } from "../domain/receivable/recordReceivablePayment.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const receivableRpc = {
  record_receivable_payment: defineRpc(rpcContract.record_receivable_payment, {
    access: { kind: "anyOf", permissions: ["receivables.manage"] },
    handle: recordReceivablePayment,
  }),
  create_credit_adjustment: defineRpc(rpcContract.create_credit_adjustment, {
    access: { kind: "anyOf", permissions: ["receivables.manage"] },
    handle: createCreditAdjustment,
  }),
  list_receivables: defineRpc(rpcContract.list_receivables, {
    access: { kind: "anyOf", permissions: ["receivables.view"] },
    handle: listReceivables,
  }),
  get_customer_ledger: defineRpc(rpcContract.get_customer_ledger, {
    access: { kind: "anyOf", permissions: ["receivables.view"] },
    handle: getCustomerLedger,
  }),
  get_customer_statement: defineRpc(rpcContract.get_customer_statement, {
    access: { kind: "anyOf", permissions: ["receivables.view"] },
    handle: getCustomerStatement,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
