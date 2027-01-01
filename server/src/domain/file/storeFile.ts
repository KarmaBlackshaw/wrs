import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import type { TFileMime } from "@wrs/contract/file";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockFile } from "./lockFile.ts";
import { toFilePath } from "./toFilePath.ts";

type TStoreFileOptions = { filesDir: string; id: string; partialPath: string; mime: TFileMime; size: number };

export const storeFile = async (ctx: TCtx, { filesDir, id, partialPath, mime, size }: TStoreFileOptions) => {
  await lockFile(ctx.trx, id);

  await ctx.trx.insertInto("file_objects").values({ id, created_at: ctx.now, uploaded_by: ctx.actor.id, mime, size }).execute();

  const target = toFilePath(filesDir, id);

  await mkdir(dirname(target), { recursive: true });
  await rm(target, { force: true });
  await rename(partialPath, target);

  const handle = await open(target, "r+");

  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
};
