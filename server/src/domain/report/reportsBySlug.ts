import type { TReportSlug } from "@wrs/contract/report";
import type { TReport } from "./defineReport.ts";
import { cashierVariance } from "./reports/cashierVariance.ts";
import { containerCountVariance } from "./reports/containerCountVariance.ts";
import { containersHeld } from "./reports/containersHeld.ts";
import { creditAging } from "./reports/creditAging.ts";
import { expenses } from "./reports/expenses.ts";
import { loanBalances } from "./reports/loanBalances.ts";
import { maintenanceDue } from "./reports/maintenanceDue.ts";
import { monthlyProfit } from "./reports/monthlyProfit.ts";
import { payrollSummary } from "./reports/payrollSummary.ts";
import { riderReconciliation } from "./reports/riderReconciliation.ts";
import { sales } from "./reports/sales.ts";
import { shortages } from "./reports/shortages.ts";
import { stockReorder } from "./reports/stockReorder.ts";
import { waterQuality } from "./reports/waterQuality.ts";

export const REPORTS_BY_SLUG: Record<TReportSlug, TReport> = {
  "rider-reconciliation": riderReconciliation,
  shortages,
  "cashier-variance": cashierVariance,
  sales,
  "credit-aging": creditAging,
  "containers-held": containersHeld,
  "container-count-variance": containerCountVariance,
  "stock-reorder": stockReorder,
  "maintenance-due": maintenanceDue,
  "water-quality": waterQuality,
  expenses,
  "payroll-summary": payrollSummary,
  "loan-balances": loanBalances,
  "monthly-profit": monthlyProfit,
};
