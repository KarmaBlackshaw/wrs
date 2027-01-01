import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";

export const readFilesDirProblem = async (filesDir: string) => {
  try {
    const stats = await stat(filesDir);

    if (!stats.isDirectory()) {
      return `  FILES_DIR: ${filesDir} is not a folder.`;
    }

    await access(filesDir, constants.W_OK);
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      return `  FILES_DIR: the folder ${filesDir} does not exist. Create it, or connect the drive it is on.`;
    }

    return `  FILES_DIR: the server cannot write to ${filesDir}.`;
  }

  return undefined;
};
