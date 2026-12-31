import cookie from "@fastify/cookie";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Pool } from "pg";
import { createDb } from "./db/createDb.ts";
import { createLoginLimiter } from "./domain/auth/createLoginLimiter.ts";
import { clientErrorResponse } from "./lib/errors/clientErrorResponse.ts";
import { handleClientError } from "./lib/errors/handleClientError.ts";
import { handleError } from "./lib/errors/handleError.ts";
import { toLoggedError } from "./lib/errors/toLoggedError.ts";
import { authRoutes } from "./routes/auth.ts";
import { healthRoutes } from "./routes/health.ts";
import { rpcRoutes } from "./routes/rpc.ts";
import { rpcRegistry } from "./rpc/index.ts";

export const DRAIN_MS = 8_000;

const REQUEST_TIMEOUT_MS = 120_000;

export const buildApp = ({ pool, logger }: { pool: Pool } & Pick<FastifyServerOptions, "logger">) => {
  const loggerOptions = logger === true ? {} : logger;

  const app = Fastify({
    logger: loggerOptions ? { ...loggerOptions, serializers: { ...loggerOptions.serializers, err: toLoggedError } } : false,
    trustProxy: "loopback",
    requestTimeout: REQUEST_TIMEOUT_MS,
    return503OnClosing: false,
    clientErrorHandler: handleClientError,
    frameworkErrors: handleError,
  });

  app.removeContentTypeParser("text/plain");

  app.setErrorHandler(handleError);

  app.setNotFoundHandler((request, reply) => {
    const { statusCode, body } = clientErrorResponse(404);

    return reply.status(statusCode).send(body);
  });

  // Fastify closes only the connections already idle when close starts, so a busy keep-alive or silent connection would hang the stop.
  app.addHook("preClose", async () => {
    app.server.keepAliveTimeout = 1;
    setTimeout(() => app.server.closeAllConnections(), DRAIN_MS).unref();
  });

  pool.on("error", (error) => {
    app.log.error({ err: error }, "database connection failed");
  });

  app.addHook("onClose", async () => {
    await pool.end();
  });

  const db = createDb(pool);

  app.register(cookie);
  app.register(healthRoutes, { prefix: "/api", db });
  app.register(authRoutes, { prefix: "/api/auth", db, limiter: createLoginLimiter() });
  app.register(rpcRoutes, { prefix: "/api/rpc", db, registry: rpcRegistry });

  return app;
};
