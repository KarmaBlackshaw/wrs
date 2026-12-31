import type { TParityCase } from "../types.ts";

export type TCaseGroup = { position: number; parityCase: TParityCase }[];

const MAX_GROUP_SIZE = 50;

export const groupCases = (cases: readonly TParityCase[]): TCaseGroup[] => {
  const entries = cases.map((parityCase, position) => ({ position, parityCase }));
  const byState = Map.groupBy(entries, ({ parityCase }) => parityCase.stateHash);

  return [...byState.values()].flatMap((sameState) => {
    const bySetup = Map.groupBy(sameState, ({ parityCase }) => JSON.stringify(parityCase.setup));
    const ordered = [...bySetup.values()].flat();

    return Array.from({ length: Math.ceil(ordered.length / MAX_GROUP_SIZE) }, (_, index) =>
      ordered.slice(index * MAX_GROUP_SIZE, (index + 1) * MAX_GROUP_SIZE)
    );
  });
};
