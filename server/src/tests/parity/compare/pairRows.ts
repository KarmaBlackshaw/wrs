import type { TRowDiff } from "../types.ts";
import { blankNewIds } from "./blankNewIds.ts";
import { toBlankRowText } from "./toBlankRowText.ts";
import type { TRowPairs, TSides } from "./types.ts";

const hasNewId = (text: string) => blankNewIds(text) !== text;

const PAIRING_RULES: ((oracle: TRowDiff, node: TRowDiff) => boolean)[] = [
  (oracle, node) => oracle.key === node.key,
  (oracle, node) => hasNewId(oracle.key) && hasNewId(node.key) && toBlankRowText(oracle) === toBlankRowText(node),
  (oracle, node) => hasNewId(oracle.key) && hasNewId(node.key),
];

const sortRows = (rows: TRowDiff[]) => rows.toSorted((first, second) => (toBlankRowText(first) < toBlankRowText(second) ? -1 : 1));

export const pairRows = ({ oracle, node }: TSides): TRowPairs => {
  const extra = sortRows(node.rows);
  const pairs: TRowPairs["pairs"] = [];
  let missing = sortRows(oracle.rows);

  for (const isPair of PAIRING_RULES) {
    missing = missing.filter((oracleRow) => {
      const index = extra.findIndex((candidate) => candidate.table === oracleRow.table && isPair(oracleRow, candidate));
      const [nodeRow] = index === -1 ? [] : extra.splice(index, 1);

      if (nodeRow) {
        pairs.push({ oracle: oracleRow, node: nodeRow });
      }

      return nodeRow === undefined;
    });
  }

  return { pairs, missing, extra };
};
