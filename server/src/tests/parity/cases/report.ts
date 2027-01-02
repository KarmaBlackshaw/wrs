import { rpcContract } from "@wrs/contract/rpc/index";
import type { TCasesByFunction } from "../types.ts";
import { cashierVarianceCases } from "./report/cashierVariance.ts";
import { containerCountVarianceCases } from "./report/containerCountVariance.ts";
import { containersHeldCases } from "./report/containersHeld.ts";
import { creditAgingCases } from "./report/creditAging.ts";
import { csvCases } from "./report/csv.ts";
import { expensesCases } from "./report/expenses.ts";
import { loanBalancesCases } from "./report/loanBalances.ts";
import { maintenanceDueCases } from "./report/maintenanceDue.ts";
import { monthlyProfitCases } from "./report/monthlyProfit.ts";
import { payrollSummaryCases } from "./report/payrollSummary.ts";
import { rangeCases } from "./report/range.ts";
import { riderReconciliationCases } from "./report/riderReconciliation.ts";
import { salesCases } from "./report/sales.ts";
import { shortagesCases } from "./report/shortages.ts";
import { stockReorderCases } from "./report/stockReorder.ts";
import { waterQualityCases } from "./report/waterQuality.ts";

const CASES = [
  ...riderReconciliationCases,
  ...shortagesCases,
  ...cashierVarianceCases,
  ...salesCases,
  ...creditAgingCases,
  ...containersHeldCases,
  ...containerCountVarianceCases,
  ...stockReorderCases,
  ...maintenanceDueCases,
  ...waterQualityCases,
  ...expensesCases,
  ...payrollSummaryCases,
  ...loanBalancesCases,
  ...monthlyProfitCases,
  ...rangeCases,
  ...csvCases,
];

export const reportCases: TCasesByFunction = {
  get_report: { ...rpcContract.get_report, cases: CASES, races: [] },
  report_csv: { ...rpcContract.report_csv, cases: CASES, races: [] },
};
