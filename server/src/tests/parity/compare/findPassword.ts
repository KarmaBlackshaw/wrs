import type { TPasswordMatcher } from "../types.ts";
import { UNKNOWN_HASH } from "./unknownHash.ts";

type TFindPassword = { cell: string; candidates: { path: string; text: string }[]; isPasswordMatch: TPasswordMatcher };

export const findPassword = async ({ cell, candidates, isPasswordMatch }: TFindPassword) => {
  // pgcrypto does not know $2b$ and answers with a wrong value instead of an error.
  const hash = cell.replace("$2b$", () => "$2a$");

  for (const { path, text } of candidates) {
    const isMatch = await isPasswordMatch({ text, hash });

    if (isMatch) {
      return `<password ${path}>`;
    }
  }

  return UNKNOWN_HASH;
};
