import type { TCaseResult, TCaseRun, TCaseSource, TOutcome, TParityCase } from "../../../../parity/types.ts";

type TRunOptions = { name: string; source?: TCaseSource; verdict?: TCaseResult["verdict"]; oldOutcome?: TOutcome; fn?: string };

export const toRun = ({ name, source = "recorded", verdict = "passed", oldOutcome = { kind: "ok", result: null }, fn = "pay" }: TRunOptions): TCaseRun => {
  const parityCase: TParityCase = { name, fn, source, args: { name }, now: "2026-01-01T00:00:00.000Z", stateHash: "base", sequences: {} };
  const differences = verdict === "failed" ? [{ path: `rows ${name} amount`, oracle: "125", node: "124" }] : [];
  const notes = verdict === "unhandled" ? ["connection lost"] : [];

  return { parityCase, oldOutcome, result: { parityCase, verdict, differences, notes } };
};
