import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { approveCustomer } from "../domain/customer/approveCustomer.ts";
import { createCustomer } from "../domain/customer/createCustomer.ts";
import { listCustomers } from "../domain/customer/listCustomers.ts";
import { readCustomer } from "../domain/customer/readCustomer.ts";
import { setCustomerCredit } from "../domain/customer/setCustomerCredit.ts";
import { setCustomerDepositWaiver } from "../domain/customer/setCustomerDepositWaiver.ts";
import { updateCustomer } from "../domain/customer/updateCustomer.ts";
import { toBodyReader } from "../lib/validation/toBodyReader.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const createArgs = z.strictObject({ body: z.unknown().optional() });

export const customerRpc = {
  list_customers: defineRpc(rpcContract.list_customers, {
    access: { kind: "anyOf", permissions: ["sales.customers_view", "sales.counter", "receivables.collect", "trips.drive", "reports.view"] },
    handle: listCustomers,
  }),
  get_customer: defineRpc(rpcContract.get_customer, {
    access: { kind: "anyOf", permissions: ["sales.customers_view", "sales.counter", "receivables.view", "receivables.collect", "trips.drive"] },
    handle: (ctx, { id }) => readCustomer(ctx, id),
  }),
  create_customer: defineRpc(
    { args: createArgs, result: rpcContract.create_customer.result },
    {
      access: { kind: "anyOf", permissions: ["sales.customers_manage", "sales.counter"], inHandler: "the rider workspace is refused" },
      handle: (ctx, raw) => createCustomer(ctx, { readBody: toBodyReader(raw) }),
    }
  ),
  update_customer: defineRpc(rpcContract.update_customer, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: updateCustomer,
  }),
  approve_customer: defineRpc(rpcContract.approve_customer, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: approveCustomer,
  }),
  set_customer_credit: defineRpc(rpcContract.set_customer_credit, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: setCustomerCredit,
  }),
  set_customer_deposit_waiver: defineRpc(rpcContract.set_customer_deposit_waiver, {
    access: { kind: "anyOf", permissions: ["sales.customers_manage"] },
    handle: setCustomerDepositWaiver,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
