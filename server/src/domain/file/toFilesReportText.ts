import type { TFilesReport } from "./TFilesReport.ts";

export const toFilesReportText = (report: TFilesReport) => {
  const toSection = (heading: string, lines: string[]) => (lines.length === 0 ? [] : [heading, ...lines.toSorted()]);
  const toIdLines = (ids: string[]) => ids.map((id) => `  ${id}`);

  const refusalLines = report.isRemoveRefused
    ? [
        "Nothing was removed: the database lists no uploads, but the files folder holds files. DATABASE_URL probably points to the wrong database, or the database is empty.",
      ]
    : [];

  const sections = [
    toSection("Files without a database row, older than 24 hours:", toIdLines(report.filesWithoutRow)),
    toSection("Files without a database row, changed in the last 24 hours, left alone:", toIdLines(report.recentFilesWithoutRow)),
    toSection("Removed:", toIdLines(report.removed)),
    toSection(
      "Could not check or remove:",
      report.failed.map(({ id, reason }) => `  ${id}: ${reason}`)
    ),
    toSection("Database rows without a file:", toIdLines(report.rowsWithoutFile)),
    toSection("File records without an upload row:", toIdLines(report.filesRowsWithoutUpload)),
    toSection(
      "Database rows whose file has another size:",
      report.wrongSizes.map(({ id, expected, actual }) => `  ${id}: row ${expected} bytes, file ${actual} bytes`)
    ),
    toSection("Names in the files folder that this program does not know:", toIdLines(report.unknownNames)),
  ].flat();

  const unregisteredLines = report.unregisteredCount > 0 ? [`Uploads not yet attached to a file record: ${report.unregisteredCount}`] : [];
  const body = [...refusalLines, ...sections, ...unregisteredLines];

  return `${["Files check", ...(body.length === 0 ? ["Nothing found."] : body)].join("\n")}\n`;
};
