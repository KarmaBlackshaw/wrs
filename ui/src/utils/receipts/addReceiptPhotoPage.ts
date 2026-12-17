import type { TReceipt } from "@wrs/contract/receipt";
import type { jsPDF } from "jspdf";

import { RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_PAGE_HEIGHT_MM, RECEIPT_PDF_PAGE_WIDTH_MM } from "@/constants/receipt";
import type { TReceiptPhoto } from "@/types";

export function addReceiptPhotoPage(doc: jsPDF, { receipt, photo }: { receipt: TReceipt; photo: TReceiptPhoto }) {
  const maxWidth = RECEIPT_PDF_PAGE_WIDTH_MM - RECEIPT_PDF_MARGIN_MM * 2;
  const top = RECEIPT_PDF_MARGIN_MM + 16;
  const maxHeight = RECEIPT_PDF_PAGE_HEIGHT_MM - top - RECEIPT_PDF_MARGIN_MM;
  const scale = Math.min(maxWidth / photo.width, maxHeight / photo.height);

  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text(doc.splitTextToSize(receipt.merchant, maxWidth), RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_MARGIN_MM + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(82, 82, 91);
  doc.text(`${formatDate(receipt.date)} | ${formatPdfMoney(receipt.total)}`, RECEIPT_PDF_MARGIN_MM, RECEIPT_PDF_MARGIN_MM + 12);

  doc.addImage(photo.dataUrl, photo.format, RECEIPT_PDF_MARGIN_MM, top, photo.width * scale, photo.height * scale);
}
