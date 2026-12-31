import type { TCells, TDifference } from "../types.ts";
import { UNKNOWN_HASH } from "./unknownHash.ts";

type TCompareCells = { path: string; suffix: string; oracle: TCells; node: TCells };

const describeCell = (cell: string | null | undefined) => (cell === undefined ? "<absent>" : (cell ?? "<null>"));

export const compareCells = ({ path, suffix, oracle, node }: TCompareCells): TDifference[] => {
  const columns = new Set([...Object.keys(oracle), ...Object.keys(node)]);

  return [...columns].flatMap((column) => {
    const oracleCell = oracle[column];
    const nodeCell = node[column];

    if (oracleCell === nodeCell && oracleCell !== UNKNOWN_HASH) {
      return [];
    }

    const problem = oracleCell === nodeCell ? " (hash cannot be checked)" : "";

    return [{ path: `${path} ${column}${suffix}${problem}`, oracle: describeCell(oracleCell), node: describeCell(nodeCell) }];
  });
};
