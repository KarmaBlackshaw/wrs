import { toPtoAllowance } from "../employee/toPtoAllowance.ts";

type TLeaveDaysOptions = {
  hireDate: string;
  years: readonly { year: number; fullDays: number; throughPeriod: number; inPeriod: number }[];
};

export const toLeaveDays = ({ hireDate, years }: TLeaveDaysOptions) => {
  let paid = 0;
  let unpaid = 0;

  for (const { year, fullDays, throughPeriod, inPeriod } of years) {
    const allowance = toPtoAllowance({ fullDays, hireDate, year });
    const covered = Math.min(inPeriod, Math.max(0, allowance - (throughPeriod - inPeriod)));
    paid += covered;
    unpaid += inPeriod - covered;
  }

  return { paid, unpaid };
};
