import { isDeepStrictEqual } from "node:util";
import type { TMappedRows, TRowDiff } from "../types.ts";

export const diffMappedRows = ({ before, after }: { before: TMappedRows; after: TMappedRows }): TRowDiff[] => {
  const tables = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();

  return tables.flatMap((table) => {
    const rowsBefore = before[table] ?? {};
    const rowsAfter = after[table] ?? {};
    const keys = [...new Set([...Object.keys(rowsBefore), ...Object.keys(rowsAfter)])].sort();

    return keys
      .map((key) => ({ table, key, before: rowsBefore[key] ?? null, after: rowsAfter[key] ?? null }))
      .filter((diff) => !isDeepStrictEqual(diff.before, diff.after));
  });
};
