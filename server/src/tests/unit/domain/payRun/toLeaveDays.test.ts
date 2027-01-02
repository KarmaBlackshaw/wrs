import { expect, test } from "vitest";
import { toLeaveDays } from "../../../../domain/payRun/toLeaveDays.ts";

const EARLIER = "2025-03-01";

test.each([
  { name: "nothing taken", hireDate: EARLIER, years: [{ year: 2026, fullDays: 5, throughPeriod: 0, inPeriod: 0 }], paid: 0, unpaid: 0 },
  { name: "all within the allowance", hireDate: EARLIER, years: [{ year: 2026, fullDays: 5, throughPeriod: 5, inPeriod: 5 }], paid: 5, unpaid: 0 },
  {
    name: "leave before the period used part of the allowance",
    hireDate: EARLIER,
    years: [{ year: 2026, fullDays: 5, throughPeriod: 7, inPeriod: 3 }],
    paid: 1,
    unpaid: 2,
  },
  {
    name: "leave before the period used more than the allowance",
    hireDate: EARLIER,
    years: [{ year: 2026, fullDays: 5, throughPeriod: 9, inPeriod: 3 }],
    paid: 0,
    unpaid: 3,
  },
  {
    name: "each year has its own allowance and its own earlier leave",
    hireDate: EARLIER,
    years: [
      { year: 2026, fullDays: 5, throughPeriod: 7, inPeriod: 4 },
      { year: 2027, fullDays: 2, throughPeriod: 6, inPeriod: 6 },
    ],
    paid: 4,
    unpaid: 6,
  },
  {
    name: "somebody hired in the second year has no leave in the first",
    hireDate: "2027-04-01",
    years: [
      { year: 2026, fullDays: 12, throughPeriod: 2, inPeriod: 2 },
      { year: 2027, fullDays: 12, throughPeriod: 11, inPeriod: 11 },
    ],
    paid: 9,
    unpaid: 4,
  },
  {
    name: "half a day of allowance is not paid",
    hireDate: "2026-07-01",
    years: [{ year: 2026, fullDays: 15, throughPeriod: 9, inPeriod: 9 }],
    paid: 7,
    unpaid: 2,
  },
])("$name", ({ hireDate, years, paid, unpaid }) => {
  expect(toLeaveDays({ hireDate, years })).toEqual({ paid, unpaid });
});
