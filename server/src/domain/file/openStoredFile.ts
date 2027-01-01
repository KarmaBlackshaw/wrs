import type { Stats } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";
import { toFilePath } from "./toFilePath.ts";

type TOpenStoredFileOptions = { filesDir: string; id: string; size: number; log: Pick<FastifyBaseLogger, "error"> };

export const openStoredFile = async ({ filesDir, id, size, log }: TOpenStoredFileOptions) => {
  const path = toFilePath(filesDir, id);
  let handle: FileHandle;

  try {
    handle = await open(path, "r");
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      log.error({ id }, "The file of this row is missing on disk.");

      return undefined;
    }

    throw error;
  }

  let stats: Stats;

  try {
    stats = await handle.stat();
  } catch (error) {
    await handle.close();
    throw error;
  }

  if (!stats.isFile() || stats.size !== size) {
    await handle.close();
    log.error({ id, rowSize: size, diskSize: stats.size }, "The file on disk has another size than its row.");

    return undefined;
  }

  return handle;
};
