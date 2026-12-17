import type { jsPDF } from "jspdf";

import { RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_PAGE_HEIGHT_MM, RECEIPT_PDF_PAGE_WIDTH_MM } from "@/constants/receipt";

export function addPdfPageNumbers(doc: jsPDF) {
  const count = doc.getNumberOfPages();

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(113, 113, 122);

  for (let page = 1; page <= count; page += 1) {
    doc.setPage(page);
    doc.text(`Page ${page} of ${count}`, RECEIPT_PDF_PAGE_WIDTH_MM - RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_PAGE_HEIGHT_MM - 6, { align: "right" });
  }
}
