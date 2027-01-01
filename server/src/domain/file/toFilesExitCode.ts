import type { TFilesReport } from "./TFilesReport.ts";

export const toFilesExitCode = ({ rowsWithoutFile, filesRowsWithoutUpload, wrongSizes, failed, filesWithoutRow, isRemoveRefused }: TFilesReport) => {
  const problems = [rowsWithoutFile, filesRowsWithoutUpload, wrongSizes, failed, filesWithoutRow];
  const hasProblem = isRemoveRefused || problems.some((lines) => lines.length > 0);

  return hasProblem ? 1 : 0;
};
