import type { FastifyBaseLogger } from "fastify";
import { checkAccess } from "../../access/checkAccess.ts";
import { FILE_ACCESS } from "../../constants/file.ts";
import { runInTransaction } from "../../db/runInTransaction.ts";
import { makeCtx } from "../../lib/context/makeCtx.ts";
import { notFound } from "../../lib/errors/notFound.ts";
import { canReadFile } from "./canReadFile.ts";
import { openStoredFile } from "./openStoredFile.ts";
import type { TFileCall } from "./TFileCall.ts";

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

  const handle = await openStoredFile({ filesDir, id, size: row.size, log });

  if (handle === undefined) {
    throw notFound();
  }

  return { stream: handle.createReadStream(), mime: row.mime, size: row.size };
};
