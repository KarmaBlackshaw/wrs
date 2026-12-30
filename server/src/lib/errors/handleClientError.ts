import { STATUS_CODES } from "node:http";
import type { Socket } from "node:net";
import type { ConnectionError } from "fastify";
import { clientErrorResponse } from "./clientErrorResponse.ts";

const PARSER_STATUSES: Partial<Record<string, number>> = { HPE_HEADER_OVERFLOW: 431, ERR_HTTP_REQUEST_TIMEOUT: 408 };

export const handleClientError = (error: ConnectionError, socket: Socket) => {
  if (error.code === "ECONNRESET" || !socket.writable) {
    socket.destroy();

    return;
  }

  const { statusCode, body } = clientErrorResponse(PARSER_STATUSES[error.code] ?? 400);
  const payload = JSON.stringify(body);

  const head = [
    `HTTP/1.1 ${statusCode} ${STATUS_CODES[statusCode]}`,
    `Content-Length: ${Buffer.byteLength(payload)}`,
    "Content-Type: application/json; charset=utf-8",
    "Connection: close",
  ].join("\r\n");

  socket.write(`${head}\r\n\r\n${payload}`);
  socket.destroy(error);
};
