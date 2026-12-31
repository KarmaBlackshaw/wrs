import type { TRowDiff } from "../types.ts";
import { toCanonicalText } from "./toCanonicalText.ts";

export const describeRow = ({ before, after }: TRowDiff) => {
  if (before === null) {
    return `inserted ${toCanonicalText(after)}`;
  }

  return after === null ? `deleted ${toCanonicalText(before)}` : `updated to ${toCanonicalText(after)}`;
};
