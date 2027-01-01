import type { FastifyRequest } from "fastify";

export const readWorkspace = (request: FastifyRequest) => {
  const header = request.headers["x-workspace"];

  return typeof header === "string" ? header : undefined;
};
