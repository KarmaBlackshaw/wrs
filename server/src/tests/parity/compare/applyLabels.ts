import { mapRowTexts } from "./mapRowTexts.ts";
import { mapStrings } from "./mapStrings.ts";
import { replaceNewIds } from "./replaceNewIds.ts";
import type { TIdLabels, TSide } from "./types.ts";

export const applyLabels = (side: TSide, labels: TIdLabels): TSide => {
  const replace = (text: string) => replaceNewIds(text, labels);

  return { ...side, response: mapStrings(side.response, replace), rows: mapRowTexts(side.rows, replace) };
};
