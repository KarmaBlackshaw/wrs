import type { TPayLine } from "@wrs/contract/payroll";
import type { selectPayLines } from "./selectPayLines.ts";

type TPayLineRow = Awaited<ReturnType<ReturnType<typeof selectPayLines>["executeTakeFirstOrThrow"]>>;

export const toPayLine = (row: TPayLineRow): TPayLine => {
  const gross = row.base + row.incentive + row.adjustmentsTotal;
  const deductionsTotal = row.deductions.reduce((total, { amount }) => total + amount, 0);

  return { ...row, gross, deductionsTotal, creditPayback: Math.max(0, row.net - (gross - deductionsTotal)) };
};
