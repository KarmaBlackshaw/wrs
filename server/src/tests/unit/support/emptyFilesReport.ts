import type { TFilesReport } from "../../../domain/file/TFilesReport.ts";

export const EMPTY_REPORT: TFilesReport = {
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
