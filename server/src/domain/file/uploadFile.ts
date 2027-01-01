import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { MAX_FILE_BYTES } from "@wrs/contract/rules/fileLimits";
import { checkAccess } from "../../access/checkAccess.ts";
import { FILE_ACCESS, TEMP_DIR } from "../../constants/file.ts";
import { runInTransaction } from "../../db/runInTransaction.ts";
import { makeCtx } from "../../lib/context/makeCtx.ts";
import { fileTooLarge } from "../../lib/errors/fileTooLarge.ts";
import { fileTypeNotAllowed } from "../../lib/errors/fileTypeNotAllowed.ts";
import { detectMime } from "./detectMime.ts";
import { readHead } from "./readHead.ts";
import { storeFile } from "./storeFile.ts";
import type { TFileCall } from "./TFileCall.ts";
import { writePartialFile } from "./writePartialFile.ts";

type TUploadFileCall = TFileCall & { declaredSize?: number; source: AsyncIterable<Uint8Array> };

export const uploadFile = async ({ db, filesDir, employeeId, id, declaredSize, source }: TUploadFileCall) => {
  await runInTransaction({
    db,
    kind: "read",
    run: async (trx) => {
      const ctx = await makeCtx({ trx, actorId: employeeId });
      checkAccess(FILE_ACCESS, ctx);
    },
  });

  if (declaredSize !== undefined && declaredSize > MAX_FILE_BYTES) {
    throw fileTooLarge();
  }

  const partialPath = join(filesDir, TEMP_DIR, `${randomUUID()}.part`);

  try {
    const size = await writePartialFile(partialPath, source);
    const head = await readHead(partialPath);
    const mime = detectMime(head);

    if (mime === undefined) {
      throw fileTypeNotAllowed();
    }

    await runInTransaction({
      db,
      kind: "write",
      run: async (trx) => {
        const ctx = await makeCtx({ trx, actorId: employeeId });
        checkAccess(FILE_ACCESS, ctx);
        await storeFile(ctx, { filesDir, id, partialPath, mime, size });
      },
    });
  } finally {
    await rm(partialPath, { force: true });
  }
};
