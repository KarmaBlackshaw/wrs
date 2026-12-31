import type { TDifference } from "../types.ts";
import { compareCells } from "./compareCells.ts";
import { describeRow } from "./describeRow.ts";
import { pairRows } from "./pairRows.ts";
import type { TSides } from "./types.ts";

export const compareRows = (sides: TSides): TDifference[] => {
  const { pairs, missing, extra } = pairRows(sides);

  const changed = pairs.flatMap(({ oracle, node }) => {
    const path = `rows ${oracle.table} ${oracle.key}`;

    if ((oracle.before === null) !== (node.before === null) || (oracle.after === null) !== (node.after === null)) {
      return [{ path, oracle: describeRow(oracle), node: describeRow(node) }];
    }

    return [
      ...(oracle.key === node.key ? [] : [{ path, oracle: oracle.key, node: node.key }]),
      ...compareCells({ path, suffix: "", oracle: oracle.after ?? {}, node: node.after ?? {} }),
      ...compareCells({ path, suffix: " (before)", oracle: oracle.before ?? {}, node: node.before ?? {} }),
    ];
  });

  return [
    ...changed,
    ...missing.map((row) => ({ path: `rows ${row.table} ${row.key}`, oracle: describeRow(row), node: "<missing>" })),
    ...extra.map((row) => ({ path: `rows ${row.table} ${row.key}`, oracle: "<missing>", node: describeRow(row) })),
  ];
};
