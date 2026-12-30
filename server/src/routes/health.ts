import type { FastifyPluginAsync } from "fastify";
import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../db/createDb.ts";

const QUERY_TIMEOUT_MS = 2_000;

export const healthRoutes: FastifyPluginAsync<{ db: Kysely<TDatabase> }> = async (app, { db }) => {
  app.get("/health", { logLevel: "warn" }, async (request, reply) => {
    try {
      await sql`select 1`.execute(db, { signal: AbortSignal.timeout(QUERY_TIMEOUT_MS) });
    } catch (error) {
      request.log.error({ err: error }, "database unreachable");

      return reply.status(503).send({ status: "unavailable" });
    }

    return { status: "ok" };
  });
};
