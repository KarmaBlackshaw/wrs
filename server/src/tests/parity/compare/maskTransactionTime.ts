import { mapRowTexts } from "./mapRowTexts.ts";
import { mapStrings } from "./mapStrings.ts";
import { maskCursor } from "./maskCursor.ts";
import { replaceTimestamps } from "./replaceTimestamps.ts";
import { toTimeTokens } from "./toTimeTokens.ts";
import type { TMaskTime, TSide } from "./types.ts";

export const maskTransactionTime = ({ fn, side, times }: TMaskTime): TSide => {
  const tokens = toTimeTokens({ groups: times });

  return {
    ...side,
    response: mapStrings(maskCursor({ fn, side, times }), (text) => replaceTimestamps({ text, tokens })),
    rows: mapRowTexts(side.rows, (text) => replaceTimestamps({ text, tokens })),
  };
};
