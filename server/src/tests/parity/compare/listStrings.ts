import type { TJson } from "../types.ts";

export const listStrings = (value: TJson, path: string): { path: string; text: string }[] => {
  if (typeof value === "string") {
    return [{ path, text: value }];
  }

  if (value === null || typeof value !== "object") {
    return [];
  }

  return Object.entries(value).flatMap(([key, item]) => listStrings(item, `${path}.${key}`));
};
