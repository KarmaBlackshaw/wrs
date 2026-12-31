import type { TParityCase } from "../types.ts";
import { toDerivedCase } from "./toDerivedCase.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

const MANILA_MIDNIGHT_UTC_MS = 16 * 60 * 60 * 1000;

export const clockCases = (base: TParityCase): TParityCase[] => {
  const daysBefore = Math.floor((Date.parse(base.now) - MANILA_MIDNIGHT_UTC_MS) / DAY_MS);
  const midnight = (daysBefore + 1) * DAY_MS + MANILA_MIDNIGHT_UTC_MS;

  const toCase = (name: string, time: number) => toDerivedCase(base, { name: `clock: ${name}`, source: "clock", now: new Date(time).toISOString() });

  return [toCase("before midnight", midnight - 1), toCase("midnight", midnight)];
};
