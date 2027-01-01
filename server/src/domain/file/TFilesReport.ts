export type TWrongSize = { id: string; expected: number; actual: number };

export type TFileFailure = { id: string; reason: string };

export type TFilesReport = {
  filesWithoutRow: string[];
  recentFilesWithoutRow: string[];
  removed: string[];
  failed: TFileFailure[];
  rowsWithoutFile: string[];
  filesRowsWithoutUpload: string[];
  wrongSizes: TWrongSize[];
  unknownNames: string[];
  unregisteredCount: number;
  isRemoveRefused: boolean;
};
