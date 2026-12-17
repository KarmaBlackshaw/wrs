import { describe, expect, it } from "vitest";
import { depositDue } from "../../../src/rules/depositDue.ts";

const CONTAINER_TYPES = [
  { code: "round", depositAmount: 50 },
  { code: "slim", depositAmount: 30 },
] as const;

const CASES = [
  { name: "waived customer owes nothing", heldByType: { round: 5, slim: 0 }, depositOnFile: 0, depositWaived: true, borrowed: [], expected: 0 },
  { name: "holds nothing, borrows nothing", heldByType: { round: 0, slim: 0 }, depositOnFile: 0, depositWaived: false, borrowed: [], expected: 0 },
  { name: "holds 2 round = 100, nothing on file", heldByType: { round: 2, slim: 0 }, depositOnFile: 0, depositWaived: false, borrowed: [], expected: 100 },
  {
    name: "holds 2 + borrows 1 round = 150, 100 on file",
    heldByType: { round: 2, slim: 0 },
    depositOnFile: 100,
    depositWaived: false,
    borrowed: [{ containerType: "round", qty: 1 }],
    expected: 50,
  },
  {
    name: "deposit on file above requirement floors at 0",
    heldByType: { round: 1, slim: 0 },
    depositOnFile: 80,
    depositWaived: false,
    borrowed: [],
    expected: 0,
  },
  {
    name: "two types: (1+0)*50 + (2+1)*30 = 140, 40 on file",
    heldByType: { round: 1, slim: 2 },
    depositOnFile: 40,
    depositWaived: false,
    borrowed: [{ containerType: "slim", qty: 1 }],
    expected: 100,
  },
  {
    name: "returned units floor a type at 0: max(0, 1-3)*50 + 1*30 = 30",
    heldByType: { round: 1, slim: 1 },
    depositOnFile: 0,
    depositWaived: false,
    borrowed: [{ containerType: "round", qty: -3 }],
    expected: 30,
  },
  {
    name: "borrowed rows of one type are summed: (1+2)*50 = 150",
    heldByType: { round: 0, slim: 0 },
    depositOnFile: 0,
    depositWaived: false,
    borrowed: [
      { containerType: "round", qty: 1 },
      { containerType: "round", qty: 2 },
    ],
    expected: 150,
  },
] as const;

describe("depositDue", () => {
  it.each(CASES)("$name", ({ heldByType, depositOnFile, depositWaived, borrowed, expected }) => {
    expect(depositDue({ customer: { heldByType, depositOnFile, depositWaived }, containerTypes: [...CONTAINER_TYPES], borrowed: [...borrowed] })).toBe(
      expected
    );
  });
});
