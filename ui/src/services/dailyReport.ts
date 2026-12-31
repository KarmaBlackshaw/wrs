import type { TDailyReportQuery } from "@wrs/contract/dailyReport";

import { callRpc } from "@/lib/api/callRpc";

export function getDailySalesReport(query: TDailyReportQuery, signal?: AbortSignal) {
  return callRpc("get_daily_sales_report", { query }, { signal });
}

export function getDailyClosingReport(query: TDailyReportQuery, signal?: AbortSignal) {
  return callRpc("get_daily_closing_report", { query }, { signal });
}
