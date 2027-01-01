import type { IncomingMessage, Server } from "node:http";
import { handleClientError } from "../errors/handleClientError.ts";
import { RequestTimeoutError } from "../errors/requestTimeoutError.ts";

export type TRequestTimer = { lift: (request: IncomingMessage) => void };

type TRequestTimerOptions = { server: Server; timeoutMs: number };

export const createRequestTimer = ({ server, timeoutMs }: TRequestTimerOptions): TRequestTimer => {
  const timers = new WeakMap<IncomingMessage, NodeJS.Timeout>();

  const lift = (request: IncomingMessage) => {
    clearTimeout(timers.get(request));
    timers.delete(request);
  };

  server.prependListener("request", (request, response) => {
    if (request.complete) {
      return;
    }

    const timer = setTimeout(() => {
      timers.delete(request);

      if (request.complete) {
        return;
      }

      if (response.headersSent) {
        request.destroy();

        return;
      }

      handleClientError(new RequestTimeoutError(), request.socket);
    }, timeoutMs);

    timer.unref();
    timers.set(request, timer);
    request.once("end", () => lift(request));
    request.once("close", () => lift(request));
  });

  return { lift };
};
