import type { TOldObject } from "../types.ts";

const KINDS: readonly TOldObject["kind"][] = ["function", "view", "table", "type", "rows"];

export const toMissingObject = (key: string): TOldObject => {
  const kind = KINDS.find((name) => key.startsWith(`${name} `));

  if (!kind) {
    throw new Error(`${key} in oldSqlHashes.json starts with no known kind`);
  }

  return { kind, name: key.slice(kind.length + 1), source: "" };
};
