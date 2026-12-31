import type { TJson } from "../types.ts";

export const countValues = (value: TJson): number => {
  if (value === null) {
    return 0;
  }

  return typeof value === "object" ? Object.values(value).reduce<number>((total, member) => total + countValues(member), 0) : 1;
};
