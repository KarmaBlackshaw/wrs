import { describe, expect, test } from "vitest";
import { toPtoAllowance } from "../../../../domain/employee/toPtoAllowance.ts";

describe("toPtoAllowance", () => {
  test.each([
    { label: "hired in an earlier year", fullDays: 15, hireDate: "2025-06-15", allowance: 15 },
    { label: "hired in January of the year", fullDays: 15, hireDate: "2027-01-31", allowance: 15 },
    { label: "hired in December of the year, rounded down", fullDays: 18, hireDate: "2027-12-01", allowance: 1 },
    { label: "hired after the year", fullDays: 15, hireDate: "2028-01-01", allowance: 0 },
    { label: "5 days over 10 months", fullDays: 5, hireDate: "2027-03-01", allowance: 4 },
    { label: "0 days a year", fullDays: 0, hireDate: "2025-06-15", allowance: 0 },
  ])("$label", ({ fullDays, hireDate, allowance }) => {
    const result = toPtoAllowance({ fullDays, hireDate, year: 2027 });

    expect(result).toBe(allowance);
  });
});
