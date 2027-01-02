import { dailyClosingReportSchema, dailyReportQuerySchema, dailySalesReportSchema } from "../dailyReport.ts";
import { queryArgs } from "./args.ts";

export const dailyReportRpc = {
  get_daily_closing_report: { args: queryArgs(dailyReportQuerySchema), result: dailyClosingReportSchema },
  get_daily_sales_report: { args: queryArgs(dailyReportQuerySchema), result: dailySalesReportSchema },
};
