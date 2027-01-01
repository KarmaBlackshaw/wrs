import cookie from "@fastify/cookie";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Pool } from "pg";
import { createDb } from "./db/createDb.ts";
import { createLoginLimiter } from "./domain/auth/createLoginLimiter.ts";
import type { TReceiptReader } from "./domain/receipt/createReceiptReader.ts";
import { clientErrorResponse } from "./lib/errors/clientErrorResponse.ts";
import { handleClientError } from "./lib/errors/handleClientError.ts";
import { handleError } from "./lib/errors/handleError.ts";
import { toLoggedError } from "./lib/errors/toLoggedError.ts";
import { createRequestTimer } from "./lib/http/createRequestTimer.ts";
import { authRoutes } from "./routes/auth.ts";
import { fileRoutes } from "./routes/files.ts";
import { healthRoutes } from "./routes/health.ts";
import { receiptRoutes } from "./routes/receipts.ts";
import { rpcRoutes } from "./routes/rpc.ts";
import { rpcRegistry } from "./rpc/index.ts";

export const DRAIN_MS = 8_000;

const REQUEST_TIMEOUT_MS = 120_000;

type TBuildAppOptions = { pool: Pool; filesDir: string; readReceipt?: TReceiptReader } & Pick<FastifyServerOptions, "logger">;

export const buildApp = ({ pool, filesDir, logger, readReceipt }: TBuildAppOptions) => {
  const loggerOptions = logger === true ? {} : logger;

  const app = Fastify({
    logger: loggerOptions ? { ...loggerOptions, serializers: { ...loggerOptions.serializers, err: toLoggedError } } : false,
    trustProxy: "loopback",
    requestTimeout: 0,
    http: { headersTimeout: 60_000 },
    return503OnClosing: false,
    clientErrorHandler: handleClientError,
    frameworkErrors: handleError,
  });

  const requestTimer = createRequestTimer({ server: app.server, timeoutMs: REQUEST_TIMEOUT_MS });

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
  app.register(fileRoutes, { prefix: "/api/files", db, filesDir, requestTimer });
  app.register(receiptRoutes, { prefix: "/api/receipts", db, filesDir, readReceipt });

  return app;
};
