import type { TDailyClosingContainer } from "@wrs/contract/dailyReport";

export const toClosingContainer = (containerType: string, facts: Partial<TDailyClosingContainer> = {}): TDailyClosingContainer => ({
  containerType,
  openingFull: 0,
  openingEmpty: 0,
  out: 0,
  in: 0,
  closingFull: 0,
  closingEmpty: 0,
  ...facts,
});
