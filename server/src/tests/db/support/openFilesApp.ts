import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyServerOptions } from "fastify";
import { buildApp } from "../../../app.ts";
import { TEMP_DIR } from "../../../constants/file.ts";
import { createPool } from "../../../db/createPool.ts";
import type { TReceiptReader } from "../../../domain/receipt/createReceiptReader.ts";
import { openSeededDb } from "./openSeededDb.ts";

type TOpenFilesAppOptions = { logger?: FastifyServerOptions["logger"]; readReceipt?: TReceiptReader };

export const openFilesApp = async (options?: TOpenFilesAppOptions) => {
  const { url, db } = await openSeededDb();
  const outsideDir = await mkdtemp(join(tmpdir(), "wrs-files-outside-"));
  const filesDir = join(outsideDir, "files");
  await mkdir(join(filesDir, TEMP_DIR), { recursive: true });
  const pool = createPool(url);
  const app = buildApp({ pool, filesDir, logger: options?.logger, readReceipt: options?.readReceipt });
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const port = Number(new URL(address).port);

  const close = async () => {
    await app.close();
    await db.destroy();
    await rm(outsideDir, { recursive: true, force: true });
  };

  return { app, db, pool, url, filesDir, outsideDir, port, close };
};
