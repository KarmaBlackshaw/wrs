import type { TDailyClosingReport } from "@wrs/contract/dailyReport";

import type { TReportPdfSection } from "@/types";

const RIGHT = "right" as const;

export function buildDailyClosingPdfSections(report: TDailyClosingReport): TReportPdfSection[] {
  const { station } = report;

  return [
    {
      heading: "Station summary",
      columns: [{ label: "Item" }, { label: "Amount", align: RIGHT }],
      rows: [
        ["Drawer sessions (open)", `${station.sessions} (${station.openSessions})`],
        ["Opening cash", formatPdfMoney(station.openingCash)],
        [
          "Walk-in sales (cash / e-wallet / credit)",
          `${formatPdfMoney(station.walkInSales.cash)} / ${formatPdfMoney(station.walkInSales.eWallet)} / ${formatPdfMoney(station.walkInSales.credit)}`,
        ],
        ["Walk-in sales total", formatPdfMoney(station.walkInSales.total)],
        ["Delivery sales total", formatPdfMoney(station.deliverySales.total)],
        ["Collections", formatPdfMoney(station.collections.total)],
        ["Collections outside the drawer", formatPdfMoney(station.ownerCollections.total)],
        ["Cash walk-ins", formatPdfMoney(station.cashWalkIns)],
        ["Cash deposits", formatPdfMoney(station.cashDeposits)],
        ["Cash payments", formatPdfMoney(station.cashPayments)],
        ["Rider remittances", formatPdfMoney(station.riderRemittances)],
        ["Drawer expenses", formatPdfMoney(station.drawerExpenses)],
        ["Owner expenses", formatPdfMoney(station.ownerExpenses)],
        ["Deposit refunds", formatPdfMoney(station.depositRefunds)],
        ["Void refunds", formatPdfMoney(station.voidRefunds)],
        ["Expected cash", formatPdfMoney(station.expectedCash)],
        ["Counted cash (closed sessions)", formatPdfMoney(station.countedCash)],
        ["Variance", formatPdfMoney(station.variance)],
        ["Containers out / in", `${station.containersOut} / ${station.containersIn}`],
      ],
    },
    {
      heading: "Drawer sessions",
      columns: [
        { label: "Cashier" },
        { label: "Opened" },
        { label: "Closed" },
        { label: "Opening", align: RIGHT },
        { label: "Sales", align: RIGHT },
        { label: "Collections", align: RIGHT },
        { label: "Expenses", align: RIGHT },
        { label: "Expected", align: RIGHT },
        { label: "Counted", align: RIGHT },
        { label: "Variance", align: RIGHT },
        { label: "Out", align: RIGHT },
        { label: "In", align: RIGHT },
      ],
      rows: report.sessions.map((session) => [
        session.cashierName,
        formatTime(session.openedAt),
        session.closedAt == null ? "Open" : formatTime(session.closedAt),
        formatPdfMoney(session.openingCash),
        formatPdfMoney(session.walkInSales.total),
        formatPdfMoney(session.collections.total),
        formatPdfMoney(session.drawerExpenses),
        formatPdfMoney(session.expectedCash),
        session.countedCash == null ? "-" : formatPdfMoney(session.countedCash),
        session.variance == null ? "-" : formatPdfMoney(session.variance),
        String(session.containersOut),
        String(session.containersIn),
      ]),
    },
    {
      heading: "Containers",
      columns: [
        { label: "Type" },
        { label: "Opening full", align: RIGHT },
        { label: "Opening empty", align: RIGHT },
        { label: "Out", align: RIGHT },
        { label: "In", align: RIGHT },
        { label: "Closing full", align: RIGHT },
        { label: "Closing empty", align: RIGHT },
      ],
      rows: report.containers.map((row) => [
        row.containerType,
        String(row.openingFull),
        String(row.openingEmpty),
        String(row.out),
        String(row.in),
        String(row.closingFull),
        String(row.closingEmpty),
      ]),
    },
  ];
}
