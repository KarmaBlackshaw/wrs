import { describe, expect, test } from "vitest";
import type { TFilesReport } from "../../../../domain/file/TFilesReport.ts";
import { toFilesExitCode } from "../../../../domain/file/toFilesExitCode.ts";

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

describe("toFilesExitCode", () => {
  test.each([
    { name: "an empty report", patch: {}, code: 0 },
    { name: "only recent files without a row", patch: { recentFilesWithoutRow: ["a"] }, code: 0 },
    { name: "only unknown names", patch: { unknownNames: ["notes.txt"] }, code: 0 },
    { name: "only uploads without a file record", patch: { unregisteredCount: 3 }, code: 0 },
    { name: "only removed files", patch: { removed: ["a"] }, code: 0 },
    { name: "a row without a file", patch: { rowsWithoutFile: ["a"] }, code: 1 },
    { name: "a file record without an upload row", patch: { filesRowsWithoutUpload: ["a"] }, code: 1 },
    { name: "a refused removal", patch: { isRemoveRefused: true }, code: 1 },
    { name: "a wrong size", patch: { wrongSizes: [{ id: "a", expected: 1, actual: 2 }] }, code: 1 },
    { name: "an old file without a row", patch: { filesWithoutRow: ["a"] }, code: 1 },
    { name: "a failure", patch: { failed: [{ id: "a", reason: "busy" }] }, code: 1 },
  ])("gives $code for $name", ({ patch, code }) => {
    expect(toFilesExitCode({ ...EMPTY, ...patch })).toBe(code);
  });
});
