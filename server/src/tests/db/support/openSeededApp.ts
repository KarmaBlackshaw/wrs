import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyServerOptions } from "fastify";
import { buildApp } from "../../../app.ts";
import { TEMP_DIR } from "../../../constants/file.ts";
import { createPool } from "../../../db/createPool.ts";
import { openSeededDb } from "./openSeededDb.ts";

export const openSeededApp = async (options?: Pick<FastifyServerOptions, "logger">) => {
  const { url, db } = await openSeededDb();
  const pool = createPool(url);
  const filesDir = await mkdtemp(join(tmpdir(), "wrs-app-files-"));
  await mkdir(join(filesDir, TEMP_DIR));
  const app = buildApp({ pool, filesDir, logger: options?.logger });

  const close = async () => {
    await app.close();
    await db.destroy();
    await rm(filesDir, { recursive: true, force: true });
  };

  return { app, db, pool, close, filesDir };
};
