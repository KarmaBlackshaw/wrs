import type { TJson } from "../types.ts";
import { blankNewIds } from "./blankNewIds.ts";
import { toCanonicalText } from "./toCanonicalText.ts";

export const findReorderedIndex = (oracle: TJson[], node: TJson[]) => {
  const oracleTexts = oracle.map((item) => toCanonicalText(item, blankNewIds));
  const nodeTexts = node.map((item) => toCanonicalText(item, blankNewIds));
  const isSameItems = JSON.stringify(oracleTexts.toSorted()) === JSON.stringify(nodeTexts.toSorted());

  return isSameItems ? oracleTexts.findIndex((text, index) => text !== nodeTexts[index]) : -1;
};
