import type { TDifference } from "../types.ts";
import { blankNewIds } from "./blankNewIds.ts";
import { compareResponses } from "./compareResponses.ts";
import { compareRows } from "./compareRows.ts";
import { labelNewIds } from "./labelNewIds.ts";
import type { TFindings, TSides } from "./types.ts";

type TCompareObservations = TSides & { knownIds: ReadonlySet<string> };

const AMBIGUOUS: TDifference = {
  path: "new ids",
  oracle: "ambiguous: new rows cannot be told apart, and swapping them changes the result",
  node: "not compared",
};

const isIdOnlyDifference = ({ oracle, node }: TDifference) => oracle !== node && blankNewIds(oracle) === blankNewIds(node);

export const compareObservations = ({ oracle, node, knownIds }: TCompareObservations): TFindings => {
  const { isAmbiguous, ...sides } = labelNewIds({ oracle, node, knownIds });
  const found = [...compareResponses(sides), ...compareRows(sides)];
  const valueDifferences = found.filter((difference) => !isIdOnlyDifference(difference));
  const idDifferences = found.filter(isIdOnlyDifference);

  if (isAmbiguous) {
    return { differences: [AMBIGUOUS, ...valueDifferences], notes: [] };
  }

  if (valueDifferences.length > 0 && idDifferences.length > 0) {
    return { differences: valueDifferences, notes: [`new ids: ${idDifferences.length} places also differ, check them once the values are equal`] };
  }

  return { differences: found, notes: [] };
};
