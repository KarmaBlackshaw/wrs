import type { TJson } from "../types.ts";

export const mapStrings = (value: TJson, replace: (text: string) => string): TJson => {
  if (typeof value === "string") {
    return replace(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => mapStrings(item, replace));
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  const mapped = new Map<string, TJson>();

  for (const [key, item] of Object.entries(value)) {
    const mappedKey = replace(key);
    // Two keys can become the same token: keeping the raw key stops one value from hiding the other.
    mapped.set(mapped.has(mappedKey) ? key : mappedKey, mapStrings(item, replace));
  }

  return Object.fromEntries(mapped);
};
