import type { TParityCase } from "../types.ts";

export const toUniqueNames = (cases: readonly TParityCase[]): TParityCase[] => {
  const taken = new Set<string>();

  return cases.map((parityCase) => {
    let name = parityCase.name;

    for (let count = 2; taken.has(name); count += 1) {
      name = `${parityCase.name} ${count}`;
    }

    taken.add(name);

    return { ...parityCase, name };
  });
};
