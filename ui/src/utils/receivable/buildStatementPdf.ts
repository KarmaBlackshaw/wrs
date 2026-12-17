import type { TStatement } from "@wrs/contract/receivable";

import { AGING_LABEL, LEDGER_KIND_LABEL } from "@/types";

const MARGIN = 14;
const SECTION_GAP = 8;
const HEAD_FILL = [39, 39, 42] as const;

export async function buildStatementPdf(statement: TStatement) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let cursorY = MARGIN;

  function drawTable(options: Parameters<typeof autoTable>[1]) {
    autoTable(doc, {
      margin: { left: MARGIN, right: MARGIN },
      headStyles: { fillColor: [...HEAD_FILL] },
      styles: { fontSize: 9 },
      ...options,
      startY: cursorY,
      didDrawPage: ({ cursor }) => {
        cursorY = cursor?.y ?? cursorY;
      },
    });

    cursorY += SECTION_GAP;
  }

  doc.setFontSize(18);
  doc.text("Statement of Account", MARGIN, cursorY + 4);
  cursorY += 12;

  doc.setFontSize(11);
  doc.text(statement.customer.name, MARGIN, cursorY);
  cursorY += 5;
  doc.setFontSize(9);
  doc.text(statement.customer.phone, MARGIN, cursorY);
  cursorY += 5;
  doc.text(`Period: ${formatPeriod(statement.from, statement.to)}`, MARGIN, cursorY);
  cursorY += 5;
  doc.text(`Generated: ${formatDateTime(statement.generatedAt)}`, MARGIN, cursorY);
  cursorY += SECTION_GAP;

  drawTable({
    theme: "plain",
    body: [
      ["Opening balance", formatPdfMoney(statement.openingBalance)],
      ["Total charges", formatPdfMoney(statement.totalCharges)],
      ["Total payments and credits", formatPdfMoney(statement.totalCredits)],
      ["Closing balance", formatPdfMoney(statement.closingBalance)],
    ],
    columnStyles: { 0: { cellWidth: 80 }, 1: { halign: "right", fontStyle: "bold" } },
    tableWidth: 130,
  });

  drawTable({
    head: [["Aging", "Amount"]],
    body: statement.aging.map(({ bucket, total }) => [AGING_LABEL[bucket], formatPdfMoney(total)]),
    columnStyles: { 1: { halign: "right" } },
    tableWidth: 90,
  });

  drawTable({
    head: [["Date", "Type", "Description", "Charge", "Credit", "Balance"]],
    body: statement.entries.map((entry) => [
      formatDate(entry.occurredAt),
      LEDGER_KIND_LABEL[entry.kind],
      entry.description,
      entry.charge > 0 ? formatPdfMoney(entry.charge) : "",
      entry.credit > 0 ? formatPdfMoney(entry.credit) : "",
      formatPdfMoney(entry.balance),
    ]),
    columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
  });

  return doc.output("blob");
}
