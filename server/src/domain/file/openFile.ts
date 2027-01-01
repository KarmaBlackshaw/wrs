import type { Stats } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { FastifyBaseLogger } from "fastify";
import { checkAccess } from "../../access/checkAccess.ts";
import { FILE_ACCESS } from "../../constants/file.ts";
import { runInTransaction } from "../../db/runInTransaction.ts";
import { makeCtx } from "../../lib/context/makeCtx.ts";
import { hasErrorCode } from "../../lib/errors/hasErrorCode.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { canReadFile } from "./canReadFile.ts";
import type { TFileCall } from "./TFileCall.ts";
import { toFilePath } from "./toFilePath.ts";

type TOpenFileCall = TFileCall & { log: Pick<FastifyBaseLogger, "error"> };

export const openFile = async ({ db, filesDir, employeeId, id, log }: TOpenFileCall) => {
  const row = await runInTransaction({
    db,
    kind: "read",
    run: async (trx) => {
      const ctx = await makeCtx({ trx, actorId: employeeId });
      checkAccess(FILE_ACCESS, ctx);

      const found = await trx.selectFrom("file_objects").select(["id", "mime", "size", "uploaded_by"]).where("id", "=", id).executeTakeFirst();

      if (!found) {
        return undefined;
      }

      const isAllowed = await canReadFile(ctx, { id: found.id, uploadedBy: found.uploaded_by });

      return isAllowed ? found : undefined;
    },
  });

  if (row === undefined) {
    throw notFound();
  }

  const path = toFilePath(filesDir, id);
  let handle: FileHandle;

  try {
    handle = await open(path, "r");
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) {
      log.error({ id }, "The file of this row is missing on disk.");
      throw notFound();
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

  if (!stats.isFile() || stats.size !== row.size) {
    await handle.close();
    log.error({ id, rowSize: row.size, diskSize: stats.size }, "The file on disk has another size than its row.");
    throw notFound();
  }

  return { stream: handle.createReadStream(), mime: row.mime, size: row.size };
};
