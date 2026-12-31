import type { TParityCase } from "../types.ts";
import { countValues } from "./countValues.ts";

export const findRichestSuccess = (recorded: readonly TParityCase[]): TParityCase | undefined => {
  const successes = recorded.flatMap((parityCase) => {
    const { outcome, hasOwnTriggers } = parityCase.recording ?? {};

    return outcome?.kind === "ok" && !hasOwnTriggers ? [{ parityCase, count: countValues(outcome.result) }] : [];
  });

  return successes.toSorted((first, second) => second.count - first.count)[0]?.parityCase;
};
