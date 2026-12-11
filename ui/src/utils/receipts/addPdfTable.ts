import type { jsPDF } from "jspdf";
import type { RowInput } from "jspdf-autotable";

import { RECEIPT_PDF_MARGIN_MM } from "@/constants/receipt";

export async function addPdfTable(
  doc: jsPDF,
  { startY, head, body, rightColumns }: { startY: number; head: string[]; body: RowInput[]; rightColumns: number[] }
) {
  const { autoTable } = await import("jspdf-autotable");
  let endY = startY;

  autoTable(doc, {
    startY,
    head: [head],
    body,
    margin: { left: RECEIPT_PDF_MARGIN_MM, right: RECEIPT_PDF_MARGIN_MM, bottom: RECEIPT_PDF_MARGIN_MM },
    styles: { fontSize: 9, cellPadding: 1.8 },
    headStyles: { fillColor: [39, 39, 42] },
    didParseCell: ({ cell, column }) => {
      cell.styles.halign = rightColumns.includes(column.index) ? "right" : "left";
    },
    didDrawPage: ({ cursor }) => {
      endY = cursor?.y ?? endY;
    },
  });

  return endY;
}
