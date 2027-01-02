import { expect, it } from "vitest";
import { toDepositLines } from "../../../../domain/deposit/toDepositLines.ts";

const TYPES = [
  { code: "round", depositAmount: 200 },
  { code: "slim", depositAmount: 150 },
];

type TCase = {
  name: string;
  isWaived?: boolean;
  onFile?: number;
  held?: Record<string, number>;
  borrowed?: Record<string, number>;
  lines: { containerType: string; qty: number; amount: number }[];
};

it.each<TCase>([
  { name: "nothing held and nothing borrowed", lines: [] },
  { name: "a loan without a file", borrowed: { round: 2 }, lines: [{ containerType: "round", qty: 2, amount: 400 }] },
  { name: "held and borrowed together", held: { round: 1 }, borrowed: { round: 1 }, lines: [{ containerType: "round", qty: 2, amount: 400 }] },
  { name: "a type that is held but not in this sale", held: { slim: 1 }, borrowed: {}, lines: [{ containerType: "slim", qty: 1, amount: 150 }] },
  { name: "a file that covers all", onFile: 400, borrowed: { round: 2 }, lines: [] },
  { name: "a file one centavo short, as one whole container", onFile: 399, borrowed: { round: 2 }, lines: [{ containerType: "round", qty: 1, amount: 1 }] },
  {
    name: "a file that covers the first type and a part of the second",
    onFile: 250,
    borrowed: { slim: 2, round: 1 },
    lines: [{ containerType: "slim", qty: 2, amount: 250 }],
  },
  {
    name: "a file that the first type uses up",
    onFile: 150,
    borrowed: { round: 1, slim: 1 },
    lines: [
      { containerType: "round", qty: 1, amount: 50 },
      { containerType: "slim", qty: 1, amount: 150 },
    ],
  },
  {
    name: "more returned than held, which frees no file for the other type",
    onFile: 100,
    held: { round: 1 },
    borrowed: { round: -3, slim: 1 },
    lines: [{ containerType: "slim", qty: 1, amount: 50 }],
  },
  { name: "a waived customer", isWaived: true, held: { round: 1 }, borrowed: { slim: 1 }, lines: [] },
  {
    name: "a file below 0, paid once",
    onFile: -30,
    borrowed: { slim: 1 },
    lines: [
      { containerType: "round", qty: 1, amount: 30 },
      { containerType: "slim", qty: 1, amount: 150 },
    ],
  },
  { name: "a waived customer with a file below 0", isWaived: true, onFile: -30, lines: [{ containerType: "round", qty: 1, amount: 30 }] },
])("$name", ({ isWaived = false, onFile = 0, held = {}, borrowed = {}, lines }) => {
  const customer = { depositWaived: isWaived, depositOnFile: onFile, heldByType: held };

  expect(toDepositLines({ customer, containerTypes: TYPES, borrowedByType: new Map(Object.entries(borrowed)) })).toEqual(lines);
});

it("a type without a deposit costs nothing, and cannot carry a file below 0", () => {
  const containerTypes = [{ code: "free", depositAmount: 0 }];

  const toLines = (depositOnFile: number) =>
    toDepositLines({ customer: { depositWaived: false, depositOnFile, heldByType: { free: 2 } }, containerTypes, borrowedByType: new Map() });

  expect(toLines(0)).toEqual([]);
  expect(() => toLines(-1)).toThrow(RangeError);
});
