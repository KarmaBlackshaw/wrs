import type { FastifyReply, FastifyRequest } from "fastify";
import { clientErrorResponse } from "./clientErrorResponse.ts";
import { DomainError } from "./domainError.ts";
import { RequestTimeoutError } from "./requestTimeoutError.ts";
import { toErrorResponse } from "./toErrorResponse.ts";

const toRequestResponse = (error: unknown, request: FastifyRequest) => {
  if (error instanceof RequestTimeoutError) {
    return clientErrorResponse(408);
  }

  const isUploadAborted = request.raw.errored != null && error === request.raw.errored;

  return isUploadAborted ? clientErrorResponse(400) : toErrorResponse(error);
};

export const handleError = (error: unknown, request: FastifyRequest, reply: FastifyReply) => {
  const { statusCode, body } = toRequestResponse(error, request);

  if (statusCode >= 500 && !(error instanceof DomainError)) {
    request.log.error({ err: error }, "request failed");
  }

  return reply.status(statusCode).send(body);
};
