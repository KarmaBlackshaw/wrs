import type { TJson } from "../../types.ts";

export const BAD_BODIES: readonly (readonly [string, TJson])[] = [
  ["an empty body", {}],
  ["a null body", null],
  ["a list as the body", []],
  ["a text as the body", "body"],
];
