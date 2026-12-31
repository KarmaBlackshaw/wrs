import type { TCaseResult } from "../types.ts";
import { formatDifference } from "./formatDifference.ts";

export const formatFailure = ({ parityCase, verdict, differences, notes }: TCaseResult) => {
  const { fn, name } = parityCase;
  const [first] = differences;
  const detail = first ? formatDifference(first) : (notes[0] ?? "no message");

  return [`  ${fn}, ${name}: ${verdict}`, `    ${detail}`, `    npm run parity -- ${fn} --case "${name}"`].join("\n");
};
