import { lookupIdSchema } from "@wrs/contract/rpc/args";
import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { addPayAdjustment } from "../domain/payRun/addPayAdjustment.ts";
import { createPayRun } from "../domain/payRun/createPayRun.ts";
import { dismissPayRunShortage } from "../domain/payRun/dismissPayRunShortage.ts";
import { excludePayRunShortage } from "../domain/payRun/excludePayRunShortage.ts";
import { finalizePayRun } from "../domain/payRun/finalizePayRun.ts";
import { getMyPayslip } from "../domain/payRun/getMyPayslip.ts";
import { getPayRun } from "../domain/payRun/getPayRun.ts";
import { listPayRuns } from "../domain/payRun/listPayRuns.ts";
import { recomputePayRun } from "../domain/payRun/recomputePayRun.ts";
import { updatePayLineDays } from "../domain/payRun/updatePayLineDays.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineLateBodyRpc } from "./defineLateBodyRpc.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

const shortageArgs = z.looseObject({ id: lookupIdSchema, shortage_id: lookupIdSchema });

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
  add_pay_adjustment: defineLateBodyRpc(rpcContract.add_pay_adjustment, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: addPayAdjustment,
  }),
  update_pay_line_days: defineRpc(
    { args: z.looseObject({ id: lookupIdSchema, employee_id: lookupIdSchema }), result: rpcContract.update_pay_line_days.result },
    {
      access: { kind: "anyOf", permissions: ["payroll.manage"] },
      handle: (ctx, raw) =>
        updatePayLineDays(ctx, {
          id: raw.id,
          employeeId: raw.employee_id,
          readBody: () => parseArgs(rpcContract.update_pay_line_days.args, raw).body,
        }),
    }
  ),
  exclude_pay_run_shortage: defineRpc(
    { args: shortageArgs, result: rpcContract.exclude_pay_run_shortage.result },
    {
      access: { kind: "anyOf", permissions: ["payroll.manage"] },
      handle: (ctx, raw) =>
        excludePayRunShortage(ctx, {
          id: raw.id,
          shortageId: raw.shortage_id,
          readBody: () => parseArgs(rpcContract.exclude_pay_run_shortage.args, raw).body,
        }),
    }
  ),
  dismiss_pay_run_shortage: defineRpc(
    { args: shortageArgs, result: rpcContract.dismiss_pay_run_shortage.result },
    {
      access: { kind: "anyOf", permissions: ["payroll.manage"] },
      handle: (ctx, raw) =>
        dismissPayRunShortage(ctx, {
          id: raw.id,
          shortageId: raw.shortage_id,
          readBody: () => parseArgs(rpcContract.dismiss_pay_run_shortage.args, raw).body,
        }),
    }
  ),
  get_my_payslip: defineRpc(rpcContract.get_my_payslip, {
    access: { kind: "activeEmployee", reason: "Every employee reads their own payslip; getMyPayslip filters on the actor." },
    handle: (ctx, { run_id: runId }) => getMyPayslip(ctx, { runId }),
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
