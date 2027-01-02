import type { TReceivableBuckets } from "@wrs/contract/receivable";

export const toBuckets = (sums?: { current: number; days7: number; days15: number; days30: number }): TReceivableBuckets => ({
  current: sums?.current ?? 0,
  "7": sums?.days7 ?? 0,
  "15": sums?.days15 ?? 0,
  "30+": sums?.days30 ?? 0,
});
