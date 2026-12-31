import type { TFunctionReport } from "../types.ts";

export const formatCaseCounts = (counts: TFunctionReport["counts"]) =>
  Object.entries(counts)
    .map(([source, { passed, failed, unhandled }]) => `${passed + failed + unhandled} ${source}`)
    .join(", ");
