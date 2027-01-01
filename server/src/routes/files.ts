import { FILE_MIMES } from "@wrs/contract/rules/fileMimes";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import type { Kysely } from "kysely";
import { DOWNLOAD_IDLE_MS, UPLOAD_DRAIN_MS, UPLOAD_STALL_MS, UUID_PATTERN } from "../constants/file.ts";
import type { TDatabase } from "../db/createDb.ts";
import { openFile } from "../domain/file/openFile.ts";
import { removeFile } from "../domain/file/removeFile.ts";
import { uploadFile } from "../domain/file/uploadFile.ts";
import { DomainError, type TDomainErrorOptions } from "../lib/errors/domainError.ts";
import type { TRequestTimer } from "../lib/http/createRequestTimer.ts";
import { endIdleResponse } from "../lib/http/endIdleResponse.ts";
import { readBody } from "../lib/http/readBody.ts";
import { requireSession } from "./requireSession.ts";

const INVALID_REQUEST = { statusCode: 400, code: "validation", message: "The request is invalid." } satisfies TDomainErrorOptions;

type TFileRouteOptions = { db: Kysely<TDatabase>; filesDir: string; requestTimer: TRequestTimer };

export const fileRoutes: FastifyPluginAsync<TFileRouteOptions> = async (app, { db, filesDir, requestTimer }) => {
  const requireEmployee = async ({ request, id }: { request: FastifyRequest; id: string }) => {
    const { employeeId } = await requireSession({ db, request });

    if (!UUID_PATTERN.test(id)) {
      throw new DomainError(INVALID_REQUEST);
    }

    return employeeId;
  };

  app.removeAllContentTypeParsers();

  app.addContentTypeParser([...FILE_MIMES], (request, payload, done) => {
    done(null, payload);
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox; frame-ancestors 'none'");
  });

  app.addHook("onResponse", async (request) => {
    if (request.raw.complete) {
      return;
    }

    request.raw.resume();

    const timer = setTimeout(() => request.raw.destroy(), UPLOAD_DRAIN_MS);
    timer.unref();
    request.raw.once("close", () => clearTimeout(timer));
  });

  app.post<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const { id } = request.params;
    const employeeId = await requireEmployee({ request, id });

    if (request.body === undefined) {
      throw new DomainError(INVALID_REQUEST);
    }

    requestTimer.lift(request.raw);

    const length = request.headers["content-length"];
    const declaredSize = length === undefined ? undefined : Number(length);

    await uploadFile({ db, filesDir, employeeId, id, declaredSize, source: readBody(request.raw, UPLOAD_STALL_MS) });

    return reply.status(204).send();
  });

  app.get<{ Params: { id: string } }>("/:id", { exposeHeadRoute: false }, async (request, reply) => {
    const { id } = request.params;
    const employeeId = await requireEmployee({ request, id });
    const { stream, mime, size } = await openFile({ db, filesDir, employeeId, id, log: request.log });

    reply
      .header("content-type", FILE_MIMES.find((candidate) => candidate === mime) ?? "application/octet-stream")
      .header("content-length", size)
      .header("content-disposition", "attachment")
      .header("cache-control", "private, no-store");

    endIdleResponse(reply.raw, DOWNLOAD_IDLE_MS);

    return reply.send(stream);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const { id } = request.params;
    const employeeId = await requireEmployee({ request, id });

    await removeFile({ db, employeeId, id });

    return reply.status(204).send();
  });
};
