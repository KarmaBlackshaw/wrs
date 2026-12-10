import type { TReportPdfSpec } from "@/types";

const MARGIN = 14;
const TITLE_SIZE = 16;
const SUBTITLE_SIZE = 10;
const HEADING_SIZE = 12;
const SECTION_GAP = 10;
const HEADING_GAP = 4;
const MIN_ROOM = 40;
const HEAD_FILL: [number, number, number] = [63, 63, 70];

export async function buildReportPdf({ title, subtitle, orientation, sections }: TReportPdfSpec) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);

  const doc = new jsPDF({ orientation, unit: "mm", format: "a4" });

  doc.setFontSize(TITLE_SIZE);
  doc.text(title, MARGIN, MARGIN + 2);
  doc.setFontSize(SUBTITLE_SIZE);
  doc.text(subtitle, MARGIN, MARGIN + 9);

  let cursor = MARGIN + 9 + SECTION_GAP;

  for (const section of sections) {
    if (cursor > doc.internal.pageSize.getHeight() - MIN_ROOM) {
      doc.addPage();
      cursor = MARGIN + HEADING_SIZE / 2;
    }

    doc.setFontSize(HEADING_SIZE);
    doc.text(section.heading, MARGIN, cursor);

    let tableEnd = cursor;

    autoTable(doc, {
      startY: cursor + HEADING_GAP,
      margin: { left: MARGIN, right: MARGIN },
      head: [section.columns.map(({ label }) => label)],
      body: section.rows,
      foot: section.foot == null ? undefined : [section.foot],
      showFoot: "lastPage",
      styles: { fontSize: 8.5, cellPadding: 1.8 },
      didDrawPage: ({ cursor: position }) => {
        tableEnd = position?.y ?? tableEnd;
      },
      headStyles: { fillColor: HEAD_FILL },
      footStyles: { fillColor: [244, 244, 245], textColor: [24, 24, 27] },
      columnStyles: Object.fromEntries(section.columns.flatMap(({ align }, index) => (align === "right" ? [[index, { halign: "right" as const }]] : []))),
    });

    cursor = tableEnd + SECTION_GAP;
  }

  return doc;
}
