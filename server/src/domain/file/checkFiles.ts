import { rm } from "node:fs/promises";
import type { Kysely, Transaction } from "kysely";
import { LEFTOVER_MIN_AGE_MS } from "../../constants/file.ts";
import type { TDatabase } from "../../db/createDb.ts";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";
import { listStoredFiles } from "./listStoredFiles.ts";
import { lockFile } from "./lockFile.ts";
import { readStats } from "./readStats.ts";
import type { TFilesReport } from "./TFilesReport.ts";
import { toFilePath } from "./toFilePath.ts";
import { toReason } from "./toReason.ts";

type TCheckFilesOptions = { db: Kysely<TDatabase>; filesDir: string; shouldRemove: boolean; now: Date };

const LOCK_TIMEOUT_CODE = "55P03";

const LOCKED_REASON = "The file is locked by an upload. Run the command again.";

export const checkFiles = async ({ db, filesDir, shouldRemove, now }: TCheckFilesOptions) => {
  const { stored, unknownNames, unreadableFolders } = await listStoredFiles(filesDir);
  const objects = await db.selectFrom("file_objects").select(["id", "size"]).execute();
  const registered = await db.selectFrom("files").select("id").execute();

  const objectIds = new Set(objects.map(({ id }) => id));
  const registeredIds = new Set(registered.map(({ id }) => id));
  const candidates = [...new Set([...stored.map(({ id }) => id), ...objectIds, ...registeredIds])].toSorted();
  const isRemoveRefused = shouldRemove && stored.length > 0 && !stored.some(({ id }) => objectIds.has(id));

  const report: TFilesReport = {
    filesWithoutRow: [],
    recentFilesWithoutRow: [],
    removed: [],
    failed: unreadableFolders,
    rowsWithoutFile: [],
    filesRowsWithoutUpload: [],
    wrongSizes: [],
    unknownNames,
    unregisteredCount: objects.filter(({ id }) => !registeredIds.has(id)).length,
    isRemoveRefused,
  };

  const inspect = async (trx: Transaction<TDatabase>, id: string) => {
    await lockFile(trx, id);
    const object = await trx.selectFrom("file_objects").select(["id", "size"]).where("id", "=", id).executeTakeFirst();
    const file = await trx.selectFrom("files").select("id").where("id", "=", id).executeTakeFirst();

    if (file && !object) {
      report.filesRowsWithoutUpload.push(id);

      return;
    }

    const path = toFilePath(filesDir, id);
    const found = await readStats(path);

    if (found.kind === "unreadable") {
      report.failed.push({ id, reason: found.reason });

      return;
    }

    if (found.kind === "missing") {
      if (object) {
        report.rowsWithoutFile.push(id);
      }

      return;
    }

    const { stats } = found;

    if (object) {
      if (object.size !== stats.size) {
        report.wrongSizes.push({ id, expected: object.size, actual: stats.size });
      }

      return;
    }

    const isRecent = now.getTime() - stats.mtimeMs < LEFTOVER_MIN_AGE_MS;

    if (isRecent) {
      report.recentFilesWithoutRow.push(id);

      return;
    }

    if (!shouldRemove || isRemoveRefused) {
      report.filesWithoutRow.push(id);

      return;
    }

    try {
      await rm(path);
      report.removed.push(id);
    } catch (error) {
      report.filesWithoutRow.push(id);
      report.failed.push({ id, reason: toReason(error) });
    }
  };

  for (const id of candidates) {
    try {
      await db.transaction().execute((trx) => inspect(trx, id));
    } catch (error) {
      if (!hasErrorCode(error, LOCK_TIMEOUT_CODE)) {
        throw error;
      }

      report.failed.push({ id, reason: LOCKED_REASON });
    }
  }

  return report;
};
