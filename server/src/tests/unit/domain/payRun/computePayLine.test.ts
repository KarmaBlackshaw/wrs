import type { TPayLineDeduction } from "@wrs/contract/payroll";
import { describe, expect, test } from "vitest";
import { computePayLine, type TPayLineFigures } from "../../../../domain/payRun/computePayLine.ts";

const LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027101";
const ADVANCE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027102";
const SHORTAGE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000027103";

const carryOver = (amount: number): TPayLineDeduction => ({ kind: "carry_over", amount, refId: null, note: "From previous run" });
const advance = (amount: number): TPayLineDeduction => ({ kind: "advance", amount, refId: ADVANCE_ID, note: "Advance" });
const loan = (amount: number): TPayLineDeduction => ({ kind: "loan", amount, refId: LOAN_ID, note: "Installment 1 of 2" });
const shortage = (amount: number): TPayLineDeduction => ({ kind: "shortage", amount, refId: SHORTAGE_ID, note: "Trip · 2 Jun" });
const credit = (amount: number): TPayLineDeduction => ({ kind: "credit", amount, refId: null, note: "Unpaid rider credit" });
const unpaidLeave = (amount: number, note = "3 days over PTO"): TPayLineDeduction => ({ kind: "unpaid_leave", amount, refId: null, note });

const figuresOf = (changes: Partial<TPayLineFigures> = {}): TPayLineFigures => ({
  rateBasis: "per_period",
  baseRate: 10_000,
  capPct: "30",
  quota: 100,
  incentivePerContainer: 500,
  workingDays: 10,
  leave: { paid: 0, unpaid: 0 },
  daysOverride: null,
  adjustmentsTotal: 0,
  debts: [],
  ...changes,
});

const riderOf = ({
  deliveredByDay = [],
  outstanding = 0,
  given = 0,
  applied = 0,
}: {
  deliveredByDay?: number[];
  outstanding?: number;
  given?: number;
  applied?: number;
} = {}) => ({ deliveredByDay, credit: { outstanding, given, applied } });

test("a rider paid per day gets days, paid leave, incentive and adjustments, and pays debts and credit", () => {
  const line = computePayLine({
    rateBasis: "per_day",
    baseRate: 50_001,
    capPct: "29",
    quota: 2,
    incentivePerContainer: 700,
    workingDays: 7,
    leave: { paid: 1, unpaid: 0 },
    daysOverride: null,
    adjustmentsTotal: -2700,
    debts: [carryOver(1100), advance(2300), loan(10_700), shortage(4900)],
    rider: riderOf({ deliveredByDay: [5, 1, 4], outstanding: 9000, given: 8500, applied: 2000 }),
  });

  expect(line).toEqual({
    daysWorked: 3,
    daysWorkedOverride: null,
    delivered: 10,
    base: 200_004,
    incentive: 3500,
    adjustmentsTotal: -2700,
    deductions: [carryOver(1100), advance(2300), loan(10_700), shortage(4900), credit(7000)],
    creditHeld: 8500,
    creditRecovered: 1500,
    paidLeaveDays: 1,
    unpaidLeaveDays: 0,
    carriedOver: 0,
    net: 174_804,
  });
});

test("somebody paid per period loses unpaid leave up to the cap and carries the rest", () => {
  const line = computePayLine(
    figuresOf({
      baseRate: 1_000_001,
      capPct: "12.75",
      workingDays: 13,
      leave: { paid: 2, unpaid: 3 },
      adjustmentsTotal: 700,
      debts: [shortage(50_000)],
    })
  );

  expect(line).toEqual({
    daysWorked: 8,
    daysWorkedOverride: null,
    delivered: 0,
    base: 1_000_001,
    incentive: 0,
    adjustmentsTotal: 700,
    deductions: [shortage(50_000), unpaidLeave(77_589)],
    creditHeld: 0,
    creditRecovered: 0,
    paidLeaveDays: 2,
    unpaidLeaveDays: 3,
    carriedOver: 153_180,
    net: 873_112,
  });
});

test("a rider whose credit was paid after it was deducted gets it back on top of the net", () => {
  const line = computePayLine(figuresOf({ baseRate: 100_000, workingDays: 6, rider: riderOf({ outstanding: 1000, applied: 5200 }) }));

  expect(line).toMatchObject({
    daysWorked: 0,
    delivered: 0,
    base: 100_000,
    incentive: 0,
    deductions: [],
    creditHeld: 0,
    creditRecovered: 4200,
    carriedOver: 0,
    net: 104_200,
  });
});

test("credit given in the period and already paid back counts as recovered, on top of a payback", () => {
  const line = computePayLine(figuresOf({ rider: riderOf({ outstanding: 1000, given: 700, applied: 5200 }) }));

  expect(line).toMatchObject({ creditRecovered: 4900, creditHeld: 700, net: 14_200 });
});

test("credit already deducted by earlier runs is not listed and nothing is paid back", () => {
  const line = computePayLine(figuresOf({ rider: riderOf({ outstanding: 500, given: 900, applied: 500 }) }));

  expect(line).toMatchObject({ deductions: [], creditRecovered: 900, creditHeld: 900, net: 10_000 });
});

test("the cap cuts the credit, which is not carried over, and leaves nothing for unpaid leave", () => {
  const line = computePayLine(
    figuresOf({
      capPct: "40",
      leave: { paid: 0, unpaid: 1 },
      debts: [advance(1000)],
      rider: riderOf({ outstanding: 10_000, given: 12_000 }),
    })
  );

  expect(line).toMatchObject({
    deductions: [advance(1000), credit(3000), unpaidLeave(0, "1 day over PTO")],
    creditRecovered: 2000,
    creditHeld: 5000,
    carriedOver: 1000,
    net: 6000,
  });
});

test("the debts take the room in list order, and the ones left over stay with amount 0", () => {
  const line = computePayLine(figuresOf({ capPct: "40", debts: [advance(3000), loan(5000), shortage(2000)] }));

  expect(line).toMatchObject({ deductions: [advance(3000), loan(1000), shortage(0)], carriedOver: 6000, net: 6000 });
});

test("with no room a debt and unpaid leave stay with 0, and credit is not listed", () => {
  const line = computePayLine(
    figuresOf({
      baseRate: 9000,
      capPct: "0",
      workingDays: 9,
      leave: { paid: 0, unpaid: 2 },
      debts: [loan(700)],
      rider: riderOf({ outstanding: 500, given: 300 }),
    })
  );

  expect(line).toMatchObject({
    deductions: [loan(0), unpaidLeave(0, "2 days over PTO")],
    creditHeld: 0,
    creditRecovered: 0,
    carriedOver: 2700,
    net: 9000,
  });
});

test("the net goes below zero with a negative adjustment, and the debt is carried", () => {
  const line = computePayLine(figuresOf({ baseRate: 1000, adjustmentsTotal: -5000, debts: [shortage(300)] }));

  expect(line).toMatchObject({ deductions: [shortage(0)], carriedOver: 300, net: -4000 });
});

describe("the days worked", () => {
  const perDay: Partial<TPayLineFigures> = { rateBasis: "per_day", baseRate: 1000, workingDays: 7, leave: { paid: 2, unpaid: 1 } };

  test.each([
    { name: "are the working days less all leave", daysOverride: null, daysWorked: 4, base: 6000 },
    { name: "are 0 when changed to 0", daysOverride: 0, daysWorked: 0, base: 2000 },
    { name: "are 7 when changed to 7", daysOverride: 7, daysWorked: 7, base: 9000 },
  ])("$name", ({ daysOverride, daysWorked, base }) => {
    const line = computePayLine(figuresOf({ ...perDay, daysOverride }));

    expect(line).toMatchObject({ daysWorked, daysWorkedOverride: daysOverride, base, net: base, paidLeaveDays: 2, unpaidLeaveDays: 1 });
    expect(line.deductions).toEqual([]);
  });

  test("of a rider are the trip days, not less for leave", () => {
    const line = computePayLine(figuresOf({ ...perDay, rider: riderOf({ deliveredByDay: [0, 0, 0] }) }));

    expect(line).toMatchObject({ daysWorked: 3, base: 5000 });
  });

  test("changed by hand do not change the incentive of a rider", () => {
    const line = computePayLine(figuresOf({ ...perDay, daysOverride: 7, quota: 2, incentivePerContainer: 10, rider: riderOf({ deliveredByDay: [5] }) }));

    expect(line).toMatchObject({ daysWorked: 7, delivered: 5, incentive: 30, base: 9000, net: 9030 });
  });

  test("changed by hand do not change the base per period", () => {
    const line = computePayLine(figuresOf({ daysOverride: 2 }));

    expect(line).toMatchObject({ daysWorked: 2, daysWorkedOverride: 2, base: 10_000 });
  });
});

test("containers up to the quota of a day give no incentive and take none from another day", () => {
  const line = computePayLine(figuresOf({ quota: 2, rider: riderOf({ deliveredByDay: [2, 1] }) }));

  expect(line).toMatchObject({ daysWorked: 2, delivered: 3, incentive: 0, net: 10_000 });
});

test.each([
  { baseRate: 5, workingDays: 2, dayRate: 3 },
  { baseRate: 4, workingDays: 3, dayRate: 1 },
])("a day of $baseRate over $workingDays days costs $dayRate", ({ baseRate, workingDays, dayRate }) => {
  const line = computePayLine(figuresOf({ baseRate, workingDays, capPct: "100", leave: { paid: 0, unpaid: 1 } }));

  expect(line).toMatchObject({ deductions: [unpaidLeave(dayRate, "1 day over PTO")], carriedOver: 0, net: baseRate - dayRate });
});

test("a period with no working days has no day rate", () => {
  const line = computePayLine(figuresOf({ baseRate: 500, workingDays: 0 }));

  expect(line).toMatchObject({ daysWorked: 0, deductions: [], carriedOver: 0, net: 500 });
});

test("the room under the cap is a share of the pay with the incentive", () => {
  const line = computePayLine(figuresOf({ quota: 1, debts: [shortage(5000)], rider: riderOf({ deliveredByDay: [3] }) }));

  expect(line).toMatchObject({ incentive: 1000, deductions: [shortage(3300)], carriedOver: 1700, net: 7700 });
});
