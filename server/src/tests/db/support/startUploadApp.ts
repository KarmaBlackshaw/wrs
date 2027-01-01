import Fastify from "fastify";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { uploadFile } from "../../../domain/file/uploadFile.ts";
import { handleError } from "../../../lib/errors/handleError.ts";
import { readBody } from "../../../lib/http/readBody.ts";

type TStartUploadAppOptions = { db: Kysely<TDatabase>; filesDir: string; stallMs: number; employeeId: string };

export const startUploadApp = async ({ db, filesDir, stallMs, employeeId }: TStartUploadAppOptions) => {
  const app = Fastify();

  app.removeAllContentTypeParsers();

  app.addContentTypeParser("*", (request, payload, done) => {
    done(null, payload);
  });

  app.post<{ Params: { id: string } }>("/upload/:id", async (request, reply) => {
    await uploadFile({ db, filesDir, employeeId, id: request.params.id, source: readBody(request.raw, stallMs) });

    return reply.status(204).send();
  });

  app.setErrorHandler(handleError);

  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const port = Number(new URL(address).port);

  return { app, port };
};
