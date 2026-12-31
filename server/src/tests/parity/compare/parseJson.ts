import type { TJson } from "../types.ts";

export const parseJson = (text: string | undefined): TJson | undefined => {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};
