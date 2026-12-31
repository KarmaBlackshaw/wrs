import { toCanonicalText } from "../compare/toCanonicalText.ts";
import type { TCaseRun } from "../types.ts";

export const countDistinctCalls = (runs: readonly TCaseRun[]) => {
  const calls = runs.map(({ parityCase: { args, actorId, workspace, now, stateHash, setup = [] } }) =>
    toCanonicalText([args, actorId ?? null, workspace ?? null, now, stateHash, [...setup]])
  );

  return new Set(calls).size;
};
