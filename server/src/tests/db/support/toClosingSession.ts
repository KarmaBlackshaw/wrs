import type { TDailyClosingSession } from "@wrs/contract/dailyReport";

type TSessionFacts = Pick<TDailyClosingSession, "id" | "cashierId" | "cashierName" | "openedAt" | "closedAt"> & Partial<TDailyClosingSession>;

export const toClosingSession = (facts: TSessionFacts): TDailyClosingSession => ({
  openingCash: 0,
  cashWalkIns: 0,
  cashDeposits: 0,
  cashPayments: 0,
  riderRemittances: 0,
  drawerExpenses: 0,
  depositRefunds: 0,
  voidRefunds: 0,
  expectedCash: 0,
  countedCash: null,
  variance: null,
  walkInSales: { count: 0, cash: 0, eWallet: 0, credit: 0, total: 0 },
  collections: { count: 0, cash: 0, eWallet: 0, total: 0 },
  containersOut: 0,
  containersIn: 0,
  ...facts,
});
