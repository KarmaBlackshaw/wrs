import type { TJson } from "../types.ts";

export const toCanonicalText = (value: TJson, replace: (text: string) => string = (text) => text): string => {
  if (typeof value === "string") {
    return JSON.stringify(replace(value));
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => toCanonicalText(item, replace)).join(",")}]`;
  }

  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  const members = Object.entries(value).map(([key, item]) => `${JSON.stringify(replace(key))}:${toCanonicalText(item, replace)}`);

  return `{${members.sort().join(",")}}`;
};
