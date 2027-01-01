import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createPayPlan } from "../domain/payPlan/createPayPlan.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const payPlanRpc = {
  create_pay_plan: defineRpc(rpcContract.create_pay_plan, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: createPayPlan,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
