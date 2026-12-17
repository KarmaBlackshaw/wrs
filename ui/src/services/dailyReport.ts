import type { TDailyReportQuery } from "@wrs/contract/dailyReport";

import { supabase, unwrap } from "@/lib/supabase";

export function getDailySalesReport(query: TDailyReportQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_daily_sales_report", { query }), signal);
}

export function getDailyClosingReport(query: TDailyReportQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_daily_closing_report", { query }), signal);
}
