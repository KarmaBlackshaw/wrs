import type { z } from "zod";
import type { TJson } from "../types.ts";

const HALF = 0.5;

export const toNotWhole = ({ leaf, value }: { leaf: z.core.JSONSchema.JSONSchema; value: TJson | undefined }) => {
  const { minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER, exclusiveMinimum, exclusiveMaximum } = leaf;
  const lowest = typeof exclusiveMinimum === "number" ? exclusiveMinimum + 1 : minimum;
  const highest = typeof exclusiveMaximum === "number" ? exclusiveMaximum - 1 : maximum;
  const whole = typeof value === "number" ? value : 1;

  return Math.max(lowest, Math.min(whole, highest - 1)) + HALF;
};
