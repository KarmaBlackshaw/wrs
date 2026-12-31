import type { TParityCase, TRowChange } from "../types.ts";
import { findIds } from "./findIds.ts";

type TToKnownIdsOptions = { baseIds: ReadonlySet<string>; changes: readonly TRowChange[]; cases: readonly TParityCase[] };

export const toKnownIds = ({ baseIds, changes, cases }: TToKnownIdsOptions): ReadonlySet<string> => {
  const texts = JSON.stringify([changes, cases.map(({ args, actorId }) => [args, actorId])]);

  return baseIds.union(new Set(findIds(texts)));
};
