import { isJsonObject } from "../build/isJsonObject.ts";
import type { TJson } from "../types.ts";

export const hasKeyPath = (value: TJson, [key, ...rest]: readonly string[]): boolean => {
  if (key === undefined) {
    return true;
  }

  if (key === "*") {
    return Array.isArray(value) && value.some((item) => hasKeyPath(item, rest));
  }

  const member = isJsonObject(value) ? value[key] : undefined;

  return member !== undefined && hasKeyPath(member, rest);
};
