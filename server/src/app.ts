import Fastify, { type FastifyServerOptions } from "fastify";
import { clientErrorResponse } from "./lib/errors/clientErrorResponse.ts";
import { handleClientError } from "./lib/errors/handleClientError.ts";
import { handleError } from "./lib/errors/handleError.ts";
import { healthRoutes } from "./routes/health.ts";

export const DRAIN_MS = 8_000;

export const buildApp = (options?: Pick<FastifyServerOptions, "logger">) => {
  const app = Fastify({
    logger: options?.logger ?? false,
    return503OnClosing: false,
    clientErrorHandler: handleClientError,
    frameworkErrors: handleError,
  });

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

  app.register(healthRoutes, { prefix: "/api" });

  return app;
};
