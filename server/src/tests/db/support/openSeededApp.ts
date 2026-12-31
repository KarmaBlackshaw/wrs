import type { FastifyServerOptions } from "fastify";
import { buildApp } from "../../../app.ts";
import { createPool } from "../../../db/createPool.ts";
import { openSeededDb } from "./openSeededDb.ts";

export const openSeededApp = async (options?: Pick<FastifyServerOptions, "logger">) => {
  const { url, db } = await openSeededDb();
  const pool = createPool(url);
  const app = buildApp({ pool, logger: options?.logger });

  const close = async () => {
    await app.close();
    await db.destroy();
  };

  return { app, db, pool, close };
};
