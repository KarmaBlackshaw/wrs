import type { TCaseResult, TCaseRun } from "../types.ts";

export const toCaseResult = ({ run, hasHandler }: { run: TCaseRun; hasHandler: boolean }): TCaseResult | undefined => {
  const { parityCase, oldOutcome, result } = run;

  if (result) {
    return result;
  }

  if (oldOutcome && !hasHandler) {
    return undefined;
  }

  return { parityCase, verdict: "unhandled", differences: [], notes: [oldOutcome ? "the handler was not run" : "the case was not run"] };
};
