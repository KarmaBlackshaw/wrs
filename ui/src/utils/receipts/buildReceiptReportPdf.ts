import type { TReceiptReport } from "@wrs/contract/receipt";

import { RECEIPT_PDF_SECTION_GAP_MM } from "@/constants/receipt";
import type { TReceiptPhoto } from "@/types";

export async function buildReceiptReportPdf(report: TReceiptReport, photos: Record<string, TReceiptPhoto>) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  let y = addReportSummary(doc, report);

  const groups = [
    { title: "By category", column: "Category", rows: report.byCategory },
    { title: "By business", column: "Business", rows: report.byBusiness },
  ];

  for (const { title, column, rows } of groups) {
    const headingEnd = addPdfHeading(doc, { text: title, y });

    y =
      (await addPdfTable(doc, {
        startY: headingEnd,
        head: [column, "Receipts", "Total"],
        body: rows.map((row) => [row.label, row.count, formatPdfMoney(row.total)]),
        rightColumns: [1, 2],
      })) + RECEIPT_PDF_SECTION_GAP_MM;
  }

  await addPdfTable(doc, {
    startY: addPdfHeading(doc, { text: "Receipts", y }),
    head: ["Date", "Merchant", "Business", "Category", "Tax", "Total"],
    body: report.items.map((item) => [
      formatDate(item.date),
      item.merchant,
      item.businessName ?? "Personal",
      item.categoryLabel ?? "Uncategorized",
      formatPdfMoney(item.tax),
      formatPdfMoney(item.total),
    ]),
    rightColumns: [4, 5],
  });

  for (const receipt of report.items) {
    const photo = photos[receipt.fileId];

    if (photo != null) {
      addReceiptPhotoPage(doc, { receipt, photo });
    }
  }

  addPdfPageNumbers(doc);

  return doc.output("blob");
}
