import { isJsonObject } from "../build/isJsonObject.ts";
import type { TJson } from "../types.ts";
import { replaceTimestamps } from "./replaceTimestamps.ts";
import { toTimeTokens } from "./toTimeTokens.ts";
import type { TMaskTime } from "./types.ts";

const CURSOR_FUNCTION = "pull_snapshot";
const CURSOR_SECONDS_BEFORE = 30;

export const maskCursor = ({ fn, side: { kind, response }, times }: TMaskTime): TJson => {
  if (fn !== CURSOR_FUNCTION || kind === "error" || !isJsonObject(response) || typeof response.cursor !== "string") {
    return response;
  }

  const tokens = toTimeTokens({ groups: times, secondsBefore: CURSOR_SECONDS_BEFORE });

  return { ...response, cursor: replaceTimestamps({ text: response.cursor, tokens }) };
};
