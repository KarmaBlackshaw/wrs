import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createPayRun } from "../domain/payRun/createPayRun.ts";
import { finalizePayRun } from "../domain/payRun/finalizePayRun.ts";
import { getPayRun } from "../domain/payRun/getPayRun.ts";
import { listPayRuns } from "../domain/payRun/listPayRuns.ts";
import { recomputePayRun } from "../domain/payRun/recomputePayRun.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const payRunRpc = {
  list_pay_runs: defineRpc(rpcContract.list_pay_runs, {
    access: { kind: "anyOf", permissions: ["payroll.view"] },
    handle: listPayRuns,
  }),
  get_pay_run: defineRpc(rpcContract.get_pay_run, {
    access: { kind: "anyOf", permissions: ["payroll.view"] },
    handle: getPayRun,
  }),
  create_pay_run: defineRpc(rpcContract.create_pay_run, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: createPayRun,
  }),
  recompute_pay_run: defineRpc(rpcContract.recompute_pay_run, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: recomputePayRun,
  }),
  finalize_pay_run: defineRpc(rpcContract.finalize_pay_run, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: finalizePayRun,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
