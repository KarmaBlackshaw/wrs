import type { TDailyClosingSession } from "@wrs/contract/dailyReport";

export const toStationTotals = (sessions: TDailyClosingSession[]) => {
  const total = (amountOf: (session: TDailyClosingSession) => number) => sessions.reduce((sum, session) => sum + amountOf(session), 0);

  return {
    sessions: sessions.length,
    openSessions: sessions.filter(({ closedAt }) => closedAt == null).length,
    openingCash: total(({ openingCash }) => openingCash),
    walkInSales: {
      count: total(({ walkInSales }) => walkInSales.count),
      cash: total(({ walkInSales }) => walkInSales.cash),
      eWallet: total(({ walkInSales }) => walkInSales.eWallet),
      credit: total(({ walkInSales }) => walkInSales.credit),
      total: total(({ walkInSales }) => walkInSales.total),
    },
    collections: {
      count: total(({ collections }) => collections.count),
      cash: total(({ collections }) => collections.cash),
      eWallet: total(({ collections }) => collections.eWallet),
      total: total(({ collections }) => collections.total),
    },
    cashWalkIns: total(({ cashWalkIns }) => cashWalkIns),
    cashDeposits: total(({ cashDeposits }) => cashDeposits),
    cashPayments: total(({ cashPayments }) => cashPayments),
    riderRemittances: total(({ riderRemittances }) => riderRemittances),
    drawerExpenses: total(({ drawerExpenses }) => drawerExpenses),
    depositRefunds: total(({ depositRefunds }) => depositRefunds),
    voidRefunds: total(({ voidRefunds }) => voidRefunds),
    expectedCash: total(({ expectedCash }) => expectedCash),
    countedCash: total(({ countedCash }) => countedCash ?? 0),
    variance: total(({ variance }) => variance ?? 0),
    containersOut: total(({ containersOut }) => containersOut),
    containersIn: total(({ containersIn }) => containersIn),
  };
};
