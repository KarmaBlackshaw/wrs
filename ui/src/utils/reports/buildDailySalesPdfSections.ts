import type { TDailySalesReport } from "@wrs/contract/dailyReport";

import type { TReportPdfSection } from "@/types";

const RIGHT = "right" as const;

export function buildDailySalesPdfSections(report: TDailySalesReport): TReportPdfSection[] {
  const { totals } = report;

  return [
    {
      heading: "By channel",
      columns: [{ label: "Channel" }, { label: "Transactions", align: RIGHT }, { label: "Units", align: RIGHT }, { label: "Amount", align: RIGHT }],
      rows: report.byChannel.map((row) => [SALE_SOURCE_LABEL[row.channel], String(row.transactions), String(row.units), formatPdfMoney(row.amount)]),
      foot: ["Total", String(totals.transactions), String(totals.units), formatPdfMoney(totals.amount)],
    },
    {
      heading: "By payment method",
      columns: [{ label: "Method" }, { label: "Transactions", align: RIGHT }, { label: "Amount", align: RIGHT }],
      rows: report.byPayment.map((row) => [PAYMENT_LABEL[row.paymentType], String(row.transactions), formatPdfMoney(row.amount)]),
    },
    {
      heading: "By product",
      columns: [
        { label: "Product" },
        { label: "Walk-in qty", align: RIGHT },
        { label: "Delivery qty", align: RIGHT },
        { label: "Total qty", align: RIGHT },
        { label: "Walk-in", align: RIGHT },
        { label: "Delivery", align: RIGHT },
        { label: "Amount", align: RIGHT },
      ],
      rows: report.byProduct.map((row) => [
        row.name,
        String(row.walkInQty),
        String(row.deliveryQty),
        String(row.qty),
        formatPdfMoney(row.walkInAmount),
        formatPdfMoney(row.deliveryAmount),
        formatPdfMoney(row.amount),
      ]),
    },
    {
      heading: "By cashier",
      columns: [{ label: "Cashier" }, { label: "Transactions", align: RIGHT }, { label: "Units", align: RIGHT }, { label: "Amount", align: RIGHT }],
      rows: report.byCashier.map((row) => [row.name, String(row.transactions), String(row.units), formatPdfMoney(row.amount)]),
    },
    {
      heading: "By rider",
      columns: [{ label: "Rider" }, { label: "Transactions", align: RIGHT }, { label: "Units", align: RIGHT }, { label: "Amount", align: RIGHT }],
      rows: report.byRider.map((row) => [row.name, String(row.transactions), String(row.units), formatPdfMoney(row.amount)]),
    },
  ];
}
