import type { TDailyClosingSession } from "@wrs/contract/dailyReport";
import { expect, it } from "vitest";
import { toStationTotals } from "../../../../domain/dailyReport/toStationTotals.ts";

const toSession = (factor: number, changes: Partial<TDailyClosingSession> = {}): TDailyClosingSession => ({
  id: "00000000-0000-4000-8000-000000000001",
  cashierId: "00000000-0000-4000-8000-000000000002",
  cashierName: "Ana Cruz",
  openedAt: "2026-03-10T01:00:00.000Z",
  closedAt: "2026-03-10T09:00:00.000Z",
  openingCash: 101 * factor,
  cashWalkIns: 102 * factor,
  cashDeposits: 103 * factor,
  cashPayments: 104 * factor,
  riderRemittances: 105 * factor,
  drawerExpenses: 106 * factor,
  depositRefunds: 107 * factor,
  voidRefunds: 108 * factor,
  expectedCash: 109 * factor,
  countedCash: 110 * factor,
  variance: -111 * factor,
  containersOut: 112 * factor,
  containersIn: 113 * factor,
  walkInSales: { count: 114 * factor, cash: 115 * factor, eWallet: 116 * factor, credit: 117 * factor, total: 118 * factor },
  collections: { count: 119 * factor, cash: 120 * factor, eWallet: 121 * factor, total: 122 * factor },
  ...changes,
});

it("adds every field of every session, and only closed sessions have counted cash and a variance", () => {
  const sessions = [toSession(1), toSession(1000, { closedAt: null, countedCash: null, variance: null }), toSession(1_000_000)];

  expect(toStationTotals(sessions)).toEqual({
    sessions: 3,
    openSessions: 1,
    openingCash: 101_101_101,
    cashWalkIns: 102_102_102,
    cashDeposits: 103_103_103,
    cashPayments: 104_104_104,
    riderRemittances: 105_105_105,
    drawerExpenses: 106_106_106,
    depositRefunds: 107_107_107,
    voidRefunds: 108_108_108,
    expectedCash: 109_109_109,
    countedCash: 110_000_110,
    variance: -111_000_111,
    containersOut: 112_112_112,
    containersIn: 113_113_113,
    walkInSales: { count: 114_114_114, cash: 115_115_115, eWallet: 116_116_116, credit: 117_117_117, total: 118_118_118 },
    collections: { count: 119_119_119, cash: 120_120_120, eWallet: 121_121_121, total: 122_122_122 },
  });
});

it("is zero everywhere without a session", () => {
  expect(toStationTotals([])).toEqual({
    sessions: 0,
    openSessions: 0,
    openingCash: 0,
    cashWalkIns: 0,
    cashDeposits: 0,
    cashPayments: 0,
    riderRemittances: 0,
    drawerExpenses: 0,
    depositRefunds: 0,
    voidRefunds: 0,
    expectedCash: 0,
    countedCash: 0,
    variance: 0,
    containersOut: 0,
    containersIn: 0,
    walkInSales: { count: 0, cash: 0, eWallet: 0, credit: 0, total: 0 },
    collections: { count: 0, cash: 0, eWallet: 0, total: 0 },
  });
});
