import type { TCaseResult } from "../types.ts";
import { formatDifference } from "./formatDifference.ts";

export const formatCaseResult = ({ parityCase, verdict, differences, notes }: TCaseResult): string =>
  [
    `${parityCase.fn}, ${parityCase.name}: ${verdict}`,
    ...differences.map((difference) => `  ${formatDifference(difference)}`),
    ...notes.map((note) => `  note: ${note}`),
  ].join("\n");
