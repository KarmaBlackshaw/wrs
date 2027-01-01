import { describe, expect, test } from "vitest";
import type { TFilesReport } from "../../../../domain/file/TFilesReport.ts";
import { toFilesReportText } from "../../../../domain/file/toFilesReportText.ts";

const EMPTY: TFilesReport = {
  filesWithoutRow: [],
  recentFilesWithoutRow: [],
  removed: [],
  failed: [],
  rowsWithoutFile: [],
  filesRowsWithoutUpload: [],
  wrongSizes: [],
  unknownNames: [],
  unregisteredCount: 0,
  isRemoveRefused: false,
};

describe("toFilesReportText", () => {
  test("an empty report is the title and Nothing found.", () => {
    expect(toFilesReportText(EMPTY)).toBe("Files check\nNothing found.\n");
  });

  test.each([
    { field: "filesWithoutRow", heading: "Files without a database row, older than 24 hours:" },
    { field: "recentFilesWithoutRow", heading: "Files without a database row, changed in the last 24 hours, left alone:" },
    { field: "removed", heading: "Removed:" },
    { field: "rowsWithoutFile", heading: "Database rows without a file:" },
    { field: "filesRowsWithoutUpload", heading: "File records without an upload row:" },
    { field: "unknownNames", heading: "Names in the files folder that this program does not know:" },
  ])("prints the $field group with sorted lines under its heading", ({ field, heading }) => {
    const text = toFilesReportText({ ...EMPTY, [field]: ["b", "a"] });

    expect(text).toBe(`Files check\n${heading}\n  a\n  b\n`);
  });

  test("says why nothing was removed and names the likely cause", () => {
    const text = toFilesReportText({ ...EMPTY, filesWithoutRow: ["a"], isRemoveRefused: true });

    expect(text).toBe(
      [
        "Files check",
        "Nothing was removed: the database lists no uploads, but the files folder holds files. DATABASE_URL probably points to the wrong database, or the database is empty.",
        "Files without a database row, older than 24 hours:",
        "  a",
        "",
      ].join("\n")
    );
  });

  test("prints a wrong size line with both sizes", () => {
    const text = toFilesReportText({ ...EMPTY, wrongSizes: [{ id: "a", expected: 10, actual: 11 }] });

    expect(text).toBe("Files check\nDatabase rows whose file has another size:\n  a: row 10 bytes, file 11 bytes\n");
  });

  test("prints a failure line with its reason", () => {
    const text = toFilesReportText({ ...EMPTY, failed: [{ id: "a", reason: "EPERM: operation not permitted" }] });

    expect(text).toBe("Files check\nCould not check or remove:\n  a: EPERM: operation not permitted\n");
  });

  test("prints no heading for an empty group", () => {
    const text = toFilesReportText({ ...EMPTY, removed: ["a"] });

    expect(text).not.toContain("Database rows without a file:");
    expect(text).not.toContain("Nothing found.");
  });

  test("prints the unregistered count only when it is above zero", () => {
    expect(toFilesReportText({ ...EMPTY, unregisteredCount: 2 })).toBe("Files check\nUploads not yet attached to a file record: 2\n");
    expect(toFilesReportText(EMPTY)).not.toContain("Uploads not yet attached");
  });

  test("prints the groups in the documented order and ends with one newline", () => {
    const text = toFilesReportText({
      filesWithoutRow: ["a"],
      recentFilesWithoutRow: ["b"],
      removed: ["c"],
      failed: [{ id: "d", reason: "busy" }],
      rowsWithoutFile: ["e"],
      filesRowsWithoutUpload: ["h"],
      wrongSizes: [{ id: "f", expected: 1, actual: 2 }],
      unknownNames: ["g"],
      unregisteredCount: 1,
      isRemoveRefused: false,
    });

    expect(text).toBe(
      [
        "Files check",
        "Files without a database row, older than 24 hours:",
        "  a",
        "Files without a database row, changed in the last 24 hours, left alone:",
        "  b",
        "Removed:",
        "  c",
        "Could not check or remove:",
        "  d: busy",
        "Database rows without a file:",
        "  e",
        "File records without an upload row:",
        "  h",
        "Database rows whose file has another size:",
        "  f: row 1 bytes, file 2 bytes",
        "Names in the files folder that this program does not know:",
        "  g",
        "Uploads not yet attached to a file record: 1",
        "",
      ].join("\n")
    );

    expect(text.endsWith("\n\n")).toBe(false);
  });
});
