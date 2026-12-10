import type { TReceiptReport } from "@wrs/contract/receipt";
import type { jsPDF } from "jspdf";

import { RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_PAGE_WIDTH_MM } from "@/constants/receipt";

export function addReportSummary(doc: jsPDF, { generatedAt, filters, totals }: TReceiptReport) {
  const maxWidth = RECEIPT_PDF_PAGE_WIDTH_MM - RECEIPT_PDF_MARGIN_MM * 2;
  let y = RECEIPT_PDF_MARGIN_MM + 6;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(24, 24, 27);
  doc.text("Receipt report", RECEIPT_PDF_MARGIN_MM, y);

  y += 7;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(82, 82, 91);
  doc.text(`Generated ${formatDate(generatedAt)}`, RECEIPT_PDF_MARGIN_MM, y);

  y += 5;

  const filterLines = doc.splitTextToSize(filters.length > 0 ? `Filters: ${filters.join(" | ")}` : "Filters: none", maxWidth);

  doc.text(filterLines, RECEIPT_PDF_MARGIN_MM, y);

  y += filterLines.length * 5 + 2;
  doc.setFont("helvetica", "bold");
  doc.setTextColor(24, 24, 27);
  doc.text(`${totals.count} receipts | Total ${formatPdfMoney(totals.total)} | Tax ${formatPdfMoney(totals.tax)}`, RECEIPT_PDF_MARGIN_MM, y);

  return y + 6;
}
