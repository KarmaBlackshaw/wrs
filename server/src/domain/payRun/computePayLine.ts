import type { TRateBasis } from "@wrs/contract/employee";
import type { TPayLine, TPayLineDeduction } from "@wrs/contract/payroll";
import { toDeductionRoom } from "./toDeductionRoom.ts";

export type TPayLineFigures = {
  rateBasis: TRateBasis;
  baseRate: number;
  capPct: string;
  quota: number;
  incentivePerContainer: number;
  workingDays: number;
  leave: { paid: number; unpaid: number };
  daysOverride: number | null;
  adjustmentsTotal: number;
  debts: readonly TPayLineDeduction[];
  rider?: {
    deliveredByDay: readonly number[];
    credit: { outstanding: number; given: number; applied: number };
  };
};

export type TComputedPayLine = Omit<TPayLine, "runId" | "employeeId" | "employeeName" | "adjustments" | "deductionsTotal" | "creditPayback" | "gross">;

const sum = (amounts: readonly number[]) => amounts.reduce((total, amount) => total + amount, 0);

export const computePayLine = ({
  rateBasis,
  baseRate,
  capPct,
  quota,
  incentivePerContainer,
  workingDays,
  leave,
  daysOverride,
  adjustmentsTotal,
  debts,
  rider,
}: TPayLineFigures): TComputedPayLine => {
  const isPerDay = rateBasis === "per_day";
  const deliveredByDay = rider?.deliveredByDay ?? [];
  const daysWorked = daysOverride ?? (rider ? deliveredByDay.length : workingDays - leave.paid - leave.unpaid);
  const base = isPerDay ? baseRate * (daysWorked + leave.paid) : baseRate;
  const dayRate = isPerDay || workingDays === 0 ? 0 : Math.round(baseRate / workingDays);
  const incentive = sum(deliveredByDay.map((delivered) => Math.max(0, delivered - quota) * incentivePerContainer));
  const gross = base + incentive + adjustmentsTotal;

  let room = toDeductionRoom({ gross, capPct });

  const takeFromRoom = (amount: number) => {
    const taken = Math.min(amount, room);
    room -= taken;

    return taken;
  };

  const deductions: TPayLineDeduction[] = debts.map((debt) => ({ ...debt, amount: takeFromRoom(debt.amount) }));

  const creditDue = rider ? rider.credit.outstanding - rider.credit.applied : 0;
  const creditTaken = creditDue > 0 ? takeFromRoom(creditDue) : 0;

  if (creditTaken > 0) {
    deductions.push({ kind: "credit", amount: creditTaken, refId: null, note: "Unpaid rider credit" });
  }

  const unpaidLeave = leave.unpaid * dayRate;

  if (unpaidLeave > 0) {
    const note = `${leave.unpaid} ${leave.unpaid === 1 ? "day" : "days"} over PTO`;
    deductions.push({ kind: "unpaid_leave", amount: takeFromRoom(unpaidLeave), refId: null, note });
  }

  const deductionsTotal = sum(deductions.map(({ amount }) => amount));
  const owed = sum(debts.map(({ amount }) => amount)) + unpaidLeave;
  const creditRecovered = Math.max(0, (rider?.credit.given ?? 0) - creditDue);

  return {
    daysWorked,
    daysWorkedOverride: daysOverride,
    delivered: sum(deliveredByDay),
    base,
    incentive,
    adjustmentsTotal,
    deductions,
    creditHeld: creditRecovered + (creditDue > 0 ? creditTaken : creditDue),
    creditRecovered,
    paidLeaveDays: leave.paid,
    unpaidLeaveDays: leave.unpaid,
    carriedOver: owed - (deductionsTotal - creditTaken),
    net: gross - deductionsTotal + Math.max(0, -creditDue),
  };
};
