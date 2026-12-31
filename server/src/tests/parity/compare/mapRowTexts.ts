import type { TCells, TRowDiff } from "../types.ts";

const mapCells = (cells: TCells | null, replace: (text: string) => string): TCells | null =>
  cells && Object.fromEntries(Object.entries(cells).map(([column, text]) => [column, text === null ? null : replace(text)]));

export const mapRowTexts = (rows: TRowDiff[], replace: (text: string) => string): TRowDiff[] =>
  rows.map(({ table, key, before, after }) => ({ table, key: replace(key), before: mapCells(before, replace), after: mapCells(after, replace) }));
