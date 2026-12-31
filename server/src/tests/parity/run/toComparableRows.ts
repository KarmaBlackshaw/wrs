import type { TRowDiff } from "../types.ts";

export const toComparableRows = ({ rows, mappedRows }: { rows: readonly TRowDiff[]; mappedRows: readonly TRowDiff[] }): TRowDiff[] => [
  ...rows.filter(({ table }) => table.startsWith("public.")),
  ...mappedRows,
];
