import type { z } from "zod";
import type { TJson } from "../types.ts";

const FRACTION = 0.123456789;
const DECIMALS = 9;

export const toManyDecimals = ({ leaf, value }: { leaf: z.core.JSONSchema.JSONSchema; value: TJson | undefined }) => {
  const { minimum = -Infinity, maximum = Infinity, exclusiveMinimum, exclusiveMaximum } = leaf;
  const lowest = typeof exclusiveMinimum === "number" ? exclusiveMinimum : minimum;
  const highest = typeof exclusiveMaximum === "number" ? exclusiveMaximum : maximum;
  const start = typeof value === "number" ? value : 1;
  const inside = Math.min(Math.max(start, lowest), highest);
  const candidates = [inside + FRACTION, inside - FRACTION, lowest + (highest - lowest) * FRACTION];
  const fitting = candidates.find((candidate) => candidate > lowest && candidate < highest) ?? inside + FRACTION;

  return Number(fitting.toFixed(DECIMALS));
};
