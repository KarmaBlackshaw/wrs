import type { jsPDF } from "jspdf";

import { RECEIPT_PDF_MARGIN_MM } from "@/constants/receipt";

export function addPdfHeading(doc: jsPDF, { text, y }: { text: string; y: number }) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text(text, RECEIPT_PDF_MARGIN_MM, y);

  return y + 3;
}
