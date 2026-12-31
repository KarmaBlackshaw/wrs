import type { FastifyReply, FastifyRequest } from "fastify";
import { clientErrorResponse } from "./clientErrorResponse.ts";
import { DomainError } from "./domainError.ts";
import { toErrorResponse } from "./toErrorResponse.ts";

export const handleError = (error: unknown, request: FastifyRequest, reply: FastifyReply) => {
  const isUploadAborted = request.raw.errored != null && error === request.raw.errored;
  const { statusCode, body } = isUploadAborted ? clientErrorResponse(400) : toErrorResponse(error);

  if (statusCode >= 500 && !(error instanceof DomainError)) {
    request.log.error({ err: error }, "request failed");
  }

  return reply.status(statusCode).send(body);
};
