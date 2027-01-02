import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { expect, test } from "vitest";
import { toPayLine } from "../../../../domain/payRun/toPayLine.ts";

const ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027201";

const DEDUCTIONS: TPayLineDeduction[] = [
  { kind: "advance", amount: 300, refId: ID, note: "Advance" },
  { kind: "credit", amount: 40, refId: null, note: "Unpaid rider credit" },
];

const rowOf = ({ base, incentive, adjustmentsTotal, net }: { base: number; incentive: number; adjustmentsTotal: number; net: number }) => ({
  runId: ID,
  employeeId: ID,
  employeeName: "Asa King",
  daysWorked: 6,
  daysWorkedOverride: 6,
  delivered: 12,
  base,
  incentive,
  adjustments: [],
  adjustmentsTotal,
  deductions: DEDUCTIONS,
  creditHeld: 90,
  creditRecovered: 50,
  paidLeaveDays: 1,
  unpaidLeaveDays: 2,
  carriedOver: 7,
  net,
});

test("the gross, the deductions total and the payback come from the stored amounts", () => {
  const row = rowOf({ base: 10_000, incentive: 2000, adjustmentsTotal: -500, net: 12_160 });

  expect(toPayLine(row)).toEqual({ ...row, gross: 11_500, deductionsTotal: 340, creditPayback: 1000 });
});

test("a net that is not above the gross less the deductions has no payback", () => {
  const row = rowOf({ base: 10_000, incentive: 0, adjustmentsTotal: 0, net: 9000 });

  expect(toPayLine(row).creditPayback).toBe(0);
});

test("a gross above the highest stored number is kept whole", () => {
  const row = rowOf({ base: 2_000_000_000, incentive: 2_000_000_000, adjustmentsTotal: 2_000_000_000, net: 5_999_999_660 });

  expect(toPayLine(row)).toMatchObject({ gross: 6_000_000_000, deductionsTotal: 340, creditPayback: 0 });
});
