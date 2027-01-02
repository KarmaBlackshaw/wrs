import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { getDailyClosingReport } from "../domain/dailyReport/getDailyClosingReport.ts";
import { getDailySalesReport } from "../domain/dailyReport/getDailySalesReport.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const dailyReportRpc = {
  get_daily_closing_report: defineRpc(rpcContract.get_daily_closing_report, {
    access: { kind: "anyOf", permissions: ["reports.view"] },
    handle: getDailyClosingReport,
  }),
  get_daily_sales_report: defineRpc(rpcContract.get_daily_sales_report, {
    access: { kind: "anyOf", permissions: ["reports.view"] },
    handle: getDailySalesReport,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;
